# Xactora Engine

<img src="editor/xactoraengine.webp" alt="Logo de Xactora Engine" width="180">

Motor 3D y editor visual para crear juegos y experiencias interactivas en la web. Diseñado para mundos abiertos, escenas densas y personajes animados, con calidad visual escalable desde dispositivos móviles modestos hasta PC de alto rendimiento.

**JavaScript ES Modules · WebGPU · WGSL · Web Audio API**

Estado: alfa avanzada en desarrollo. No es todavía una versión estable 1.0 ni una certificación de calidad AAA o rendimiento móvil. La versión de distribución está en [`package.json`](package.json). Las capacidades de runtime descritas aquí no implican que todas estén expuestas como controles de autoría en el editor.

## Streaming visual y residencia TTL — 0.9.166 (candidata a checkpoint)

Extiende la residencia existente, sin otro planificador: prioridad conservadora por visibilidad, reutilización de páginas GPU frías y tiles procedurales elegibles durante 1 s, expulsión por presupuesto antes que demanda activa. Conserva cobertura espacial anterior, sombras, física, audio, identidad lógica y fences. No cambia calidad, formatos, Clock ni presupuestos. El perfil medium limita la geometría fría a 4 MiB por productor dentro de la capacidad compartida existente. Unified Update incorpora la fase TTL en `workerScene.spatialStreaming.cache`, sin acciones ni informes adicionales. Comparación local y límites: [Continuidad .166](docs/CONTINUITY_09166.md). Prueba física de .166 pendiente.

## Texturas raster y geometría — 0.9.165 (checkpoint funcional físico)

No se reduce automáticamente la residencia de texturas. Se admite el mip 0 original o se informa que no cabe; el streaming por mip requiere activación explícita. BC7 modo 6 WGSL experimental para raster alineado y dispositivos BC, con KTX2 derivado bajo `assets/.xactora-textures/` e identidad de receta y contenido. Decodificación y geometría base en Worker de recursos, GPU en Main. Preparación paginada PNG RGB/RGBA8 no entrelazado; todavía no renderiza texturas virtuales. La .160 pasó compresión BC7 física y el operador confirmó el aspecto de Krampus. La .161 estabiliza reimportación, caché en disco, subida de geometría por trozos e inventario; la auditoría física .161 pasó en UHD 605. La .162 elimina el respaldo CPU residente de derivados BC7 con lectura persistente por rangos; validación física .162 aprobada en UHD 605: 8 B de fuentes CPU, tres mapas BC7 4K y heap final observado 7,42 MiB. La .163 empaqueta mallas rígidas densas en 20/24 B por vértice con posición y UV exactas, limita escrituras RGBA y copias de readback a franjas, y usa Blob multipartes para persistencia KTX2. La .164 reemplaza esa ruta de persistencia por bandas BC7 de hasta 256 KiB, escritura incremental OPFS y transferencia binaria a disco, y prepara franjas RGBA de hasta 1 MiB en el Worker sin transferir el raster completo. El respaldo nativo del decodificador y la pirámide RGBA temporal GPU permanecen; no se promete eliminar los picos físicos hasta auditoría. [Continuidad .164](docs/CONTINUITY_09164.md). [Continuidad .163](docs/CONTINUITY_09163.md). [Continuidad .162](docs/CONTINUITY_09162.md) · [Contrato y límites](docs/TEXTURES_09160.md) · [Continuidad .161](docs/CONTINUITY_09161.md).

La .165 acota el scratch raster a 256 KiB y adapta las escrituras RGBA (inicio 128 KiB; mínimo una fila, máximo 256 KiB) según el tiempo síncrono medido. El scratch se transfiere por propiedad; las lecturas KTX2 reutilizan almacenamiento de hasta 1 MiB mediante streams. Canvas aún crea una banda temporal; la memoria nativa y las pausas del driver no tienen garantía dura. [Continuidad .165](docs/CONTINUITY_09165.md). Informe físico del operador: PASS funcional, 25/25 Worker; Krampus tres BC7 4096², 800.000 triángulos, 24 B/vértice; frío 10,922 s, recarga 2,122 s, maxSlice 14,12 ms, máximo RGBA 0,345 ms. Objetivo rAF frío aún fuera de rango (133,37 ms, recarga 17,69 ms); incremento heap recarga ~32,83 MiB, casi igual a .164. No certificar cierre temporal ni extrapolar a móvil.

## Principios de diseño

- Máxima calidad. Mínima complejidad. Cero redundancia injustificada.
- Núcleo independiente del editor y de las demos: las optimizaciones benefician a cualquier escena compatible.
- Un World autoritativo de gameplay por sesión, proyección gráfica derivada, una política de recursos, un reloj activo y un codec de escenas. Composición de actantes y componentes, no jerarquías complejas de clases.
- Simulación física, animación lógica y streaming físico independientes de la visibilidad gráfica.
- Capacidades nativas de la plataforma, sin TypeScript ni dependencias npm obligatorias. Detección de soporte WebGPU real, presupuestos y perfiles adaptativos; no asumir disponibilidad de extensiones GPU.
- Coordenadas LH tipo Unity: X+ derecha, Y+ arriba, Z+ delante; metros y radianes en el núcleo. GLB y Web Audio adaptan sus convenciones en sus respectivas fronteras.

## Arquitectura multihilo nativa — simulación, render y streaming independientes

**La arquitectura multihilo es el único estándar de ejecución de Xactora Engine.** Play, exportación y la API de juego usan obligatoriamente el Worker de simulación para escenas compatibles. No es una optimización específica de demos ni una segunda implementación del motor. Unified Update mantiene el gameplay en tiempo real mientras la CPU pueda sostener la simulación; perder una presentación gráfica no obliga a perder un paso fijo.

```mermaid
flowchart TD
    I[Input y audio nativos · main] -->|Controles procesados| S[Worker de simulación · Clock autoritativo]
    S -->|Snapshots transferibles y revisiones| P[Main · reconciliación y cámara proyectada]
    P --> W[Planificador de streaming compartido]
    W -->|Trabajo cancelable| R[Workers de recursos · GLB y procedural]
    R -->|ArrayBuffer transferibles| W
    W --> G[Main · propietario WebGPU y residencia de celdas]
    P --> G
    G --> F[WebGPU · renderer, culling, LOD, instancing]
    F -->|Fence de cola| G
    S -->|Estado y órdenes, sin PCM| I
```

| Responsabilidad | Propietario |
| --- | --- |
| Gameplay autoritativo | Worker de simulación: Actantes, scripts, físicas, animación, cámara y un único Clock activo. |
| Preparación de recursos | Workers existentes: particionado GLB y geometría procedural, con trabajos acotados y cancelables. |
| Presentación y residencia | Main: input de plataforma, proyección por identidad, Web Audio, planificador visual compartido y propiedad exclusiva de objetos WebGPU. |
| Renderizado | WebGPU: Forward+, GPU skinning/morph, culling, LOD, instancing, sombras y postprocesado del mismo renderer. |

- **Pipeline asíncrono acotado.** La simulación no espera fences gráficas. Main admite la presentación antes de solicitar matrices; si una imagen no cabe en la cola, intercambia sólo input, tiempo y eventos necesarios. Una petición en vuelo, sin acumular snapshots obsoletos. La admisión visual conserva la fase de las oportunidades rAF, no depende del instante tardío del envío anterior. Un callback ocupado no solicita otra captura; no se acumulan presentaciones para recuperar las perdidas.
- **Un único protocolo de topología revisionada.** Todas las escenas authored del Worker emplean el mismo roster lógico. Altas, bajas, reparentado, recursos residentes, poses/morph y componentes dinámicos compatibles se reconcilian con sus identidades y offsets vigentes. No hay una variante paralela de layout fijo. Los descendientes GLB conservan matrices locales; no requieren invertir transformaciones singulares.
- **Transferencia de propiedad de buffers.** Snapshots y buffers binarios de preparación usan transfer lists de `ArrayBuffer`; el Worker de simulación nunca recibe geometría ni objetos GPU. Metadatos y definiciones lógicas usan structured clone. Esto no promete zero-copy para HTTP, decodificación, memoria interna del navegador ni subida a GPU.
- **Streaming espacial coordinado.** `Engine.updateStreaming(camera)` es la entrada compartida; mantiene una sola planificación visual con prioridades, residencia y presupuestos. El Worker publica la cámara; main carga y descarga celdas GLB elegibles y procedural con un turno de admisión acotado. No existe otro planificador visual en la simulación. Las anclas de física conservan su responsabilidad independiente.
- **Identidad y memoria seguras.** Un GUID destruido no se reasigna dentro de la sesión Worker. El propietario GPU mantiene las asignaciones retiradas de instancias, celdas y deformación vivas hasta la resolución de `GPUQueue.onSubmittedWorkDone()`. No se duplica geometría por instancia ni se crean renderers o mixers paralelos.

**Evidencia física del checkpoint 0.9.146:** Unified Update completo aprobado en el equipo del operador. Worker sostuvo 599 de 600 pasos durante un bloqueo de 10 segundos del hilo principal y completó los 600 sin descartar tiempo de simulación. El caso espacial descargó un GLB real de 334.608 B, canceló una lectura en vuelo, reintentó, ejecutó 34 pasos y 34 envíos gráficos; los buffers GPU de celdas pasaron de 25.480 B a 0 B y volvieron a 25.480 B. Sin errores WebGPU registrados. Es contabilidad propia del motor, no memoria física. En la comparación de la misma escena, Worker redujo el CPU submit P50 de 0,315 a 0,250 ms (20,63%) con cadencia próxima a 60 envíos/s en ambos modos; no mide el ahorro total de CPU, energía ni FPS de pantalla.

**Evidencia física 0.9.156 (Lenovo Pentium N5030 / UHD 605):** informe completo aprobado, Worker 57,73 envíos/s frente a 58,44 de la referencia de laboratorio (−1,21%, antes −41,80%), P95 18,63 ms, simulación 59,98 Hz, cero tiempo descartado. La .157 optimiza asignaciones evitables de física y el recorrido de instancias modificadas. Validación A/B CPU y regresiones aprobadas. La .157 física posterior obtuvo 59,21 envíos/s, CPU submit P50 1,038 ms, 99,952% de comprobaciones de instancias evitadas y cero tiempo de simulación perdido. La prueba física de 24 cuerpos obtuvo P50 0,605 ms/P95 0,885 ms; sin baseline físico equivalente .156 ni medición de GC. [Método y límites](docs/EDITOR_09157.md). La .158 no cambia el núcleo: añade inventario GPU de streaming y escalabilidad Worker secuencial (1.000/2.500/5.000 Actantes). [Auditoría y límites](docs/EDITOR_09158.md).

No hay selector de modalidad, ejecución local alternativa ni fallback al hilo gráfico. El editor conserva un viewport de autoría en main (`startPreview()`), que no ejecuta scripts de gameplay ni física; los recursos WebGPU permanecen exclusivamente en main. Las pruebas diferenciales utilizan una referencia CPU en `editor/audits/`, que no forma parte del runtime exportado. Un navegador sin Worker compatible o una escena no admitida falla explícitamente. Quedan capacidades complejas, memoria CPU, audio audible, sesiones largas y móviles reales por certificar.

## Capacidades del motor

| Área | Capacidades disponibles |
| --- | --- |
| Multihilo | Worker autoritativo de gameplay, Unified Update, pipeline asíncrono acotado, Workers de preparación, snapshots transferibles, topología revisionada y planificador visual compartido; retirada GPU por fence. |
| ECS y escena | Actantes con GUID persistente, componentes habilitables, Transform jerárquico, tags y consultas OR/AND, ciclo de vida; Scene Manager de runtime con carga, reemplazo, escenas aditivas y descarga; reloj fijo y presentación; serialización JSON v1/v2 con referencias a assets. |
| Render | Forward+ agrupado, PBR HDR lineal, render graph, instancing GPU, draws indirectos, frustum culling, Hi-Z opcional, materiales opacos, mask y blend con ordenamiento compatible. |
| Iluminación | Luces ambientales, direccionales, puntuales y spot; caché de sombras, filtrado PCF y opciones CSM/PCSS; IBL HDR, SH difuso y probes locales; iluminación estática y mixta con lightmaps/atlas y política autobake cuando corresponde. |
| Postprocesado | Tone mapping Linear/None, Reinhard, ACES aproximado, Neutral y AgX aproximado; exposición manual/automática, SSAO, bloom, streak anamórfico, lens flare, viñeta, color grading, LUT 3D y AA espacial/sharpening opcionales. |
| Entorno | Cielo e iluminación ambiental, viento, vegetación deformable, niebla, lluvia y salpicaduras locales, humedad, película de agua en materiales, nieve, nubes procedurales y agua opaca visual. |
| Geometría | LOD por tamaño proyectado, perfiles configurables, generación de LOD para mallas elegibles mediante workers, impostores compartidos, instancing de geometría rígida y animada compatible. |
| Mundo abierto | Streaming visual regional, partición de GLB estáticos elegibles, HLOD exacto y simplificado conservador, LOD de terreno, prioridad de visibilidad, cancelación de trabajos, floating origin XZ y streaming físico por anclas independientes. |
| Animación | Importación de skins, clips y morph targets GLB; GPU skinning, morph GPU, animadores, blending, blend trees 1D/2D, máquinas de estados, retargeting offline y políticas LOD de geometría/animación. |
| Física | Rigidbodies estáticos/dinámicos, colisiones y barridos, colliders AABB/esfera/OBB/compound/convex/trimesh según restricciones, heightfields, capas/máscaras, triggers, sleeping, dinámica y joints limitados; consultas raycast y sphere cast. |
| Gameplay | Character Controller independiente, movimiento físico de IA o jugador, gravedad, salto, suelo, escalones y pendientes; teclado, gamepad estándar y gestos multitouch opt-in, movimiento relativo a cámara opcional y componente NPC para excluir input humano. |
| Cámaras | Camera para proyección; Camera Controller independiente con ocho modos, target explícito por GUID, control táctil de vista/vuelo, Pointer Lock opt-in y prevención opcional de obstáculos en tercera persona y órbita. |
| Audio | Web Audio nativo, AudioSource/AudioListener, audio espacial, volumen, loop, buses master/music/sfx/voice y presupuesto acumulativo de voces y PCM activo; actualización independiente de la admisión gráfica y transporte de estado authored desde el Worker. |
| Scripts | Clases de confianza registradas explícitamente; Unified Update: `onUpdate()` sin argumentos, `this.dt`, `this.actant`, `onInitialize/onEnable/onDisable/onDestroy`, frecuencia individual opcional. Sin callbacks legacy. Vinculación por asset en editor, sin ejecución implícita de JavaScript importado. |
| Recursos | Ownership de buffers/texturas, reutilización de mallas y materiales, admisión de importaciones, mips y residencia de texturas, formatos GPU según soporte, liberación y cancelación. |
| Diagnóstico | Estadísticas CPU/GPU, timestamps según capacidades, métricas de culling/LOD/triángulos/sombras/instancias, presupuestos y auditorías funcionales y de ciclo de vida. |

### Render e iluminación escalables

El editor conserva recursos referenciados por la escena activa y el historial acotado, y libera los que ya no se utilizan, preservando los materiales compartidos. La política de recursos habilita backing de texturas compactado sin pérdida en el perfil pequeño cuando es compatible. `xactora.memoryReport()` ofrece métricas de memoria explícita y heap cuando el navegador lo expone; el editor dispone de diagnóstico bajo demanda en Ayuda → Auditar editor. Las métricas no representan la RAM física total.

La preparación de luces locales reutiliza los planos del frustum por cámara y calcula la dirección sólo para luces admitidas; se conserva el orden de admisión y el layout GPU.

El renderer agrupa geometría compatible por malla, material y estado de render. Las copias de un asset pueden compartir geometría y texturas: esto reduce memoria duplicada y draw calls, pero el trabajo geométrico y de píxeles de las instancias visibles no desaparece. Los LOD, culling e impostores reducen ese trabajo cuando la política de calidad los considera adecuados.

La iluminación interna utiliza HDR lineal y presentación SDR con tone mapping. Los lightmaps HDR y probes son mecanismos de iluminación estática/mixta con validación de dependencias y atlas compartidos; se evita la contribución duplicada sólo en los casos soportados. El runtime usa `bakingLights:'autobake'` por defecto, y el editor emplea su configuración de autoría. La generación UV2, simplificación de geometría lightmapped e impostores tienen restricciones y controles experimentales. No se promete GI dinámica general ni un baker de path tracing.

Las opciones de post y entorno se activan según configuración y presupuesto. No equivalen a simulación atmosférica volumétrica completa, hidrología, fluidos, refracción física del agua ni AA temporal. Los perfiles de calidad son configuraciones escalables del mismo renderer, no motores paralelos.

### Mundo abierto y recursos

El motor puede cargar recursos GLB de forma cooperativa y cancelable, preparar geometría y derivados en workers y mantener regiones visuales residentes con límites. El streaming físico usa tiles XZ alrededor de anclas de gameplay, con sus propios límites y estados de disponibilidad. Las consultas de física no dependen del LOD ni del frustum gráfico. Los recursos compartidos sobreviven mientras hay consumidores; el sistema de recursos contabiliza asignaciones propias, no la VRAM o RAM física total del equipo.

Los mecanismos regionales requieren fuentes y configuración adecuadas al juego; no convierten automáticamente cualquier GLB en un mundo infinito sin límites. Existen formatos comprimidos nativos sujetos a capacidad y un contrato de KTX2; la transcodificación Basis universal no está empaquetada como backend funcional listo para todos los dispositivos (ver [`vendor/basis/README.md`](vendor/basis/README.md)).

### Gameplay y cámaras

Character Controller se dedica al movimiento físico. Puede recibir órdenes de una IA, de código del juego o de la entrada del jugador. Camera Controller decide posición y orientación de una cámara, sin exigir que el target sea un jugador o un personaje. Ambos componentes funcionan independientemente.

| Modo de cámara | Comportamiento |
| --- | --- |
| Fixed | Pose manual, sin control automático. |
| Free Fly | Vuelo libre con teclado y orientación por mouse. |
| WASD Fly | Navegación estilo Unreal con botón derecho + WASD. |
| Third Person | Seguimiento detrás del target, distancia/altura y orientación configurables; colisión opcional. |
| First Person | Vista a la altura configurable del target. |
| Orbit | Órbita y zoom alrededor del target; colisión opcional. |
| Top Down | Vista cenital con seguimiento. |
| Look At | Orientación hacia el target sin mover la posición. |

Para Third Person y Orbit, el SphereCast opcional usa colliders físicos actuales, incluyendo cuerpos movidos y tiles residentes. La cámara retrae la distancia al detectar obstáculos y recupera distancia gradualmente; una zona física no cargada no se interpreta como vacía. No se resuelve todavía toda penetración inicial ni se garantiza continuidad de la trayectoria entre poses. Para configurar las anclas y el radio de residencia, ver [`docs/PHYSICS_STREAMING.md`](docs/PHYSICS_STREAMING.md). Las cámaras de juego sólo actualizan su controlador durante simulación. Se conserva la lectura del seguimiento legacy para escenas anteriores sin controlador explícito. La cámara de gameplay publica su pose al final del paso fijo, después de física; el movimiento relativo usa la última vista completa de simulación. Con `interpolatePhysics:true`, el vuelo utiliza interpolación TRS y el seguimiento de targets interpolados se resuelve visualmente sin escribir estado de gameplay ni consumir input. Con escala temporal cero, el controlador de gameplay no avanza; la cámara de autoría sigue independiente. Todo gameplay requiere Worker. Ver [checkpoint 0.9.116](docs/EDITOR_09116.md) para pruebas, costes y límites.

## Editor visual

El editor es una aplicación de autoría separada del runtime. Trabaja sobre el ECS y el renderer reales, con proyectos externos en disco.

- Proyectos con `<nombre>.xac` (JSON), `assets/` y `scenes/`; apertura y conservación de `project.json` legacy sin migración automática; IDs persistentes, rutas relativas y manifiesto de dependencias de la escena derivado de las referencias authored.
- Jerarquía de actantes con menú contextual en cascada (crear hijos por categoría, expandir/contraer ramas, copiar/pegar dentro del proyecto, duplicar y eliminar), mismo menú de creación desde el botón +; búsqueda inteligente configurable por nombre, tipo de componente, nombre de script, tags y GUID con menú flotante que conserva el espacio del árbol; pestaña Escenas con proyecto padre, escenas hijas e Inspector de propiedades con autoguardado e indicador de disco; virtualización de listas; Inspector de componentes con catálogos virtualizados, edición de propiedades, reparentado, duplicación y eliminación.
- Viewport 3D con navegación RMB+WASD, gizmos, selección AABB, grilla métrica, cursor de autoría gobernado por la visibilidad general de iconos (su preferencia propia se conserva), maximización y HUD de rendimiento arrastrable dentro del viewport, doble clic para alternar FPS y detalle, recuperable desde Ver. Muestra FPS, draw calls, GPU/CPU/frame, VRAM contabilizada por el renderer de autoría (incluye recursos compartidos y en retirada) y heap JS usado que informa el navegador cuando está disponible; no es VRAM/RAM física total. Diagnóstico accesible desde Ver, no modal, flotante, arrastrable por título, con cierre, actualización bajo demanda y registro CPU; conserva métricas de la cola GPU, no controles de comparación manual (en Unified Update).
- Interfaz adaptable, temas Ice/Matrix/Graphite, tipografía del sistema, halo CSS, interruptores booleanos nativos con estilo compartido, español/inglés y preferencias locales.
- Selección incremental de filas de jerarquía y assets, edición TRS sin reconstruir paneles, selector virtualizado compartido de texturas, materiales, modelos GLB, mallas, audio, scripts, prefabs y actantes, muestras de texturas asignadas y selectores cuadrados de color sRGB con edición lineal numérica y HDR, y cola acotada de previsualizaciones de fondo.
- Biblioteca de assets con carpetas, vistas de iconos/detalle, previews PBR y animados, caché binaria; importación de GLB rígidos y animados, mallas, materiales, texturas, audio y scripts vinculables. Conservación del original GLB y extracción referenciada de subassets, sin duplicar binarios innecesariamente.
- Espacio Scripts de estilo IDE: árbol virtualizado de archivos y carpetas bajo demanda, editor JavaScript/JSON/HTML/CSS con colores de sintaxis y Markdown/TXT como texto editable, numeración, indentación, parejas de llaves, paréntesis y corchetes con colores por anidación y resaltado de pareja al mover el cursor; parejas de etiquetas HTML explícitas. Diagnóstico automático tras una pausa de escritura, con número de línea, marca de error y detalle inferior; JavaScript mediante parser de módulos Node, JSON mediante `JSON.parse`, HTML/CSS mediante comprobaciones estructurales acotadas y valores CSS reconocidos por el navegador. Verificación manual desde Edición. Autocompletado contextual JavaScript de la API Worker (`this.engine`, `this.actant`, componentes conocidos), firmas, argumento activo y correcciones de nombres al aceptar. `Ctrl+Space` solicita sugerencias JS; `Ctrl+S` guarda. Archivos de texto admitidos bajo la raíz del proyecto con escritura atómica y control de hash; las escenas JSON y prefabs admiten edición y guardado con validación del codec; al guardar la escena activa se reconstruye su autoría antes de volver al viewport. Los JSON de manifiesto legado, copias y descriptores generados se abren como copias editables descargables sin sobrescribir el original. Abrir archivos sueltos permite editarlos y descargarlos. No ejecuta JS ni monta HTML/CSS del usuario durante el análisis. Implementación específica en `editor/script-editor.js`, sin dependencias externas. Asistencia léxica hasta 64 Ki caracteres; no servidor semántico completo, validador HTML/CSS de conformidad ni análisis de lenguajes embebidos. Archivos mayores hasta 2 MiB en texto plano, comprobación explícita de sintaxis JS/JSON. Escena, Scripts y Configuración son excluyentes: se suspende el render de autoría fuera de Escena y se desmonta Scripts al salir, conservando un borrador y los recursos de autoría. Paleta e iconos sin glow, menú contextual sin toolbar duplicada.
- Materiales `.mat` persistentes, mapas PBR y edición compartida, gestión de referencias y recursos; reimportación GLB compatible con estructura existente. Al importar GLB, se conserva el GUID/identificador authored si existe, o el ID persistente de asset si no existe; los descriptores vinculan las primitivas a los `.mat`. Se extraen valores por defecto, propiedades glTF, extensiones y metadatos de texturas en una sección de procedencia independiente de los valores PBR activos. Specular (KHR_materials_specular) y Specular Glossiness (KHR_materials_pbrSpecularGlossiness) comparten el PBR WGSL; otras extensiones y configuraciones UV/sampler no soportadas se conservan como datos. El .mat es la autoridad: al abrir una escena se resuelven sus materiales por ID y se actualiza su manifest derivado únicamente si cambió. Las escenas cerradas se sincronizan al abrirlas. El Inspector evita guardados de material sin cambios efectivos. Los materiales residentes sólo conservan la receta gráfica; la procedencia GLB se conserva en disco y se consulta al inspeccionar el archivo. La reimportación GLB explícita y compatible restablece los .mat conservando identidades.
- Selección y transporte de clips, play/pause/restart/stop, seek y navegación de preview; estados temporales de animación no se escriben como configuración authored.
- Prefabs como plantillas de jerarquías independientes, creación de nuevas copias con GUIDs propios, edición explícita de plantillas. Prefabs vinculados y overrides pospuestos.
- Vista de autoría independiente por escena: posición y rotación del viewport en `editorViewport` dentro del JSON de escena; recuperación al abrir, guardado automático por gesto o ráfaga de rueda, sin historial ni cámara runtime. Escenas antiguas sin metadata usan la vista predeterminada.
- Autoguardado FIFO, historial Undo/Redo acotado, generación directa de la escena v2 sin construir un documento v1 intermedio, reutilización del JSON de transacción en la solicitud de guardado, comprobación de tamaño UTF-8 sin asignación de Blob cuando el límite está garantizado, escritura de escena atómica por archivo, indicadores de guardado y validación de documentos antes de reconstruir.
- La navegación de autoría (RMB + WASD/Q/E) usa el delta CPU no escalado del Clock antes de la admisión gráfica, no la cadencia de presentación. Sólo registra su consumidor durante el gesto; guarda la pose del viewport con el flujo existente. No necesita un Worker exclusivo para la cámara ni ejecuta scripts de gameplay durante edición.
- La toolbar de autoría contiene Play y una mini lista con tilde para elegir viewport (predeterminado) o nueva pestaña. La resolución de prueba se configura en Configuración → Juego (preferencia local, predeterminada Libre). Al jugar dentro del viewport, `toolbargame` sustituye la toolbar de autoría: reanudar, pausa, paso, Inspector de ejecución en pausa, Stop y maximización/restauración con iconos. El juego embebido no dibuja su antigua barra de comandos; se distinguen el borde de juego y los paneles/menu inertes y atenuados. Stop devuelve el control al editor; la maximización y el arrastre de los tres separadores no reinician la sesión ni desbloquean la autoría. La nueva pestaña conserva sus controles autónomos. Ambas opciones reutilizan el mismo paquete/runtime de exportación en un origen loopback temporal de sólo lectura; permite ejecutar scripts authored sin acceso directo a la API de autoría. El viewport suspende el loop del editor y Stop conserva la escena original. Únicamente el runtime multihilo para escenas compatibles, con topología lógica y visual revisionada, modelos GLB nativos dinámicos y streaming espacial compartido, incluidos scripts de confianza con la cabecera estándar del editor o imports nativos relativos. El empaquetador adapta únicamente el primer import exacto de `Script` desde `xactora` en la copia Worker; no modifica el archivo de autoría ni implementa un compilador general. Los módulos se registran solamente en el Worker de simulación. El runtime separa el manifiesto gráfico ya preparado del documento headless. No hay modo de ejecución alternativo ni sandbox universal. Ver [arquitectura vigente](docs/EDITOR_09148.md).
- Crear/Abrir proyecto valida la ruta absoluta según el servidor local; una carpeta existente nunca se sobrescribe y el diálogo ofrece abrirla explícitamente, conservando la validación del manifiesto.
- Auditorías centralizadas en Ayuda, incluida validación WebGPU nativa en equipos compatibles.

## Inicio rápido

Requisitos: Node.js 20 o superior para el servidor de desarrollo y un navegador con WebGPU habilitado y adaptador compatible. No se necesita instalar paquetes npm para ejecutar el proyecto. Usar localhost o HTTPS, no `file://`.

En Windows, extraer el ZIP completo y ejecutar `START.bat`. Abre el editor en **http://127.0.0.1:8918/editor/**.

En cualquier plataforma, desde la carpeta del motor:

```bash
node tools/server.js --open
```

Alternativamente, `npm start` utiliza el puerto 8080 sin apertura automática; abrir `http://127.0.0.1:8080/editor/`. Ayuda → Auditar editor ejecuta en un clic la auditoría nativa, memoria antes/después, Web Audio e input sintético y registra el JSON en la consola. Los laboratorios técnicos independientes siguen accesibles directamente en `/editor/audits/` (rutas antiguas `/examples/` redirigidas). El puerto puede configurarse mediante `PORT`, pero las preferencias de LocalStorage corresponden al origen de cada puerto. Si el puerto habitual está ocupado, detener el servidor anterior antes de abrir la versión nueva. Crear o abrir un proyecto válido para iniciar la autoría. Los proyectos no deben almacenarse dentro de los archivos de distribución del motor.

### Uso del runtime desde JavaScript

Para juegos exportados, el manifest v2 y `openProjectGame()` abren siempre la sesión autoritativa. Reexportar los paquetes anteriores a .148; no existe fallback de simulación local. Las escenas persistentes v2 y los prefabs v1 conservan su formato.

```js
import { openProjectGame } from './src/assets/project-game.js';
const game = await openProjectGame(document.querySelector('#game'),
    new URL('./game.json', import.meta.url), { allowProjectScripts: true });
await game.play();
// await game.pause(); await game.step(); await game.dispose();
```

`allowProjectScripts: true` autoriza explícitamente el código de confianza del paquete. No es un sandbox de código hostil. Para integraciones directas, `xactoraengine.create(canvas, options)` inicializa WebGPU de forma asíncrona; después abrir una sesión con `openWorkerScene` (ver abajo). La entrada clásica `src/xactoraengine.global.js` expone la misma clase tras resolver `xactoraengineReady`. Servir `src/` completo por HTTP/HTTPS. `start()` necesita una sesión Worker abierta; `startPreview()` sirve exclusivamente para autoría. `dispose()` libera recursos y termina la sesión. Los scripts de gameplay actúan sobre `this.actant` y `this.engine` dentro del Worker; main no modifica sus espejos para cambiar el juego.

### Entrada táctil de gameplay

`xactora.input.setTouchControls(true)` habilita gestos en el canvas enfocable (`tabindex="0"`); `false` los desactiva, limpia las entradas y restaura su estilo `touch-action` previo. El paquete de Play captura la entrada y limpia su estado en Pause/Stop. No se captura el resto de la página.

| Zona del canvas | Gesto y efecto |
| --- | --- |
| Mitad izquierda | Stick flotante: arrastrar desde el punto inicial para movimiento analógico en X/Z. |
| Mitad derecha, excepto esquina de salto | Arrastrar para orientar cámaras Free Fly, WASD Fly, First Person, Third Person u Orbit. |
| Último 25% de ancho y alto (esquina inferior derecha) | Pulsación de salto en personajes con `playerInput:true`. |

Se mantienen roles por contacto, incluso si el dedo cruza otra zona; un dedo por rol, con hasta tres contactos simultáneos. El teclado tiene prioridad de movimiento, luego el stick táctil activo, luego el gamepad. Free Fly y WASD Fly consumen el movimiento para la cámara; los modos con target no lo consumen. En móvil WASD Fly admite gestos sin botón derecho; con mouse conserva su regla original. Fixed, Top Down y Look At no consumen el arrastre de vista. No hay pinch, vuelo vertical táctil ni HUD de juego personalizable todavía. Los controles pertenecen al canvas del juego aislado. El consumidor puede diseñar su propia interfaz usando punteros crudos con los gestos integrados desactivados.

### Escenas en runtime, NPC y tags

`game.load('Second.json')` cambia la escena declarada del paquete, cierra ordenadamente la sesión anterior y abre el Worker siguiente. Los cambios de transformaciones, físicas y Actantes de gameplay pertenecen a scripts del Worker. Por ejemplo:

```js
onUpdate() {
    this.engine.physics.setCharacterMove(this.actant, 0, 1);
}
```

NPC es un marcador habilitable que excluye input humano; no añade IA ni avoidance. Las consultas por tags son sensibles a mayúsculas. Pointer Lock se solicita mediante un gesto explícito en el canvas del juego; Pause/Stop liberan la captura. El editor no ejecuta scripts de proyecto en su origen.

### Uso del multihilo en juegos y en la API

Play y Archivo → Exportar juego utilizan obligatoriamente la arquitectura multihilo. El motor empaquetado prepara los assets autorizados y llama a la misma sesión que puede utilizar una integración JavaScript:

```js
const session = await engine.openWorkerScene(document, {
    assets,
    remoteInput: true,
    remoteAudio: true,
    interpolatePhysics: true,
    interpolatePoses: true, // si existen rigs o prefabs GLB diferidos compatibles
    morph: true
});
await session.resume();
await session.pause();
await session.step(); // paso fijo manual a escala temporal 1
await session.close(); // cierre ordenado y espera de retiros GPU
```

Usar escenas authored v2 compatibles, el motor detenido, los recursos resueltos por el propietario y un módulo de scripts de confianza (`moduleURL`, mismo origen, exportación `registerSimulationScripts`). Omitir `interpolatePoses` si no hay rigs ni prefabs diferidos. `await engine.start()` reanuda la sesión abierta; `await engine.start({singleFrame:true})` avanza un paso en pausa. `session.timing` y `engine.time` exponen el tiempo autoritativo remoto. `setFPS` limita la presentación; configurar `setTimeScale` antes de abrir. Pausar o perder foco limpia la entrada y ocultar la pestaña solicita pausa. Los callbacks de autoría `frameSystems` no ejecutan gameplay remoto. `engine.stop()` aborta inmediatamente; un cierre normal debe terminar antes de liberar los assets compartidos. Worker no es sandbox de scripts.

**Snapshots y animación.** Las matrices exactas, paletas esqueléticas y pesos morph pertenecen al paso fijo capturado. La interpolación física usa `PhysicsPresentation` en el productor; la esquelética/morph usa TRS de dos estados consecutivos aceptados, cuaterniones de arco corto y jerarquía/inverse bind existentes. No hay Animator local de gameplay. Cortes, cambios de layout, saltos, loops, discontinuidades o pistas incompatibles conservan el estado exacto. Los modelos nativos se identifican por GUID raíz y clave del nodo de origen; las matrices de sus descendientes son siempre locales.

**Topología dinámica.** Las altas pertenecen a `engine.scenes.current` al finalizar la fase fija. Se permiten Actantes rígidos, reparentado dentro de la escena, componentes lógicos compatibles, scripts registrados, render con referencias lógicas admitidas, luces, cámaras y audio remoto. El Worker no acepta sustituir la escena por un World diferente, rebase de origen ni cambios parciales de la estructura interna de modelos nativos. Un modelo completo puede instanciarse o destruirse; sus referencias a recursos compartidos se mantienen mientras haya consumidores. Límite de 10.000 Actantes vivos y 100.000 GUID emitidos por sesión; no es un registro persistente de identidades globales.

**Prefabs y carga bajo demanda.** En Exportar juego → Prefabs de ejecución, seleccionar las plantillas por GUID; guardar selección para Play. El catálogo prepara los recursos anticipadamente por defecto. La opción «Cargar recursos de prefabs bajo demanda» admite preparación asincrónica y cancelación/reintento sin bloquear el Clock:

```js
onUpdate() {
    if (!this.instance && this.engine.scenes.requestPrefab(this.prefabGuid)) {
        this.instance = this.engine.scenes.instantiatePrefab(this.prefabGuid);
    }
}
```

`requestPrefab` sólo informa disponibilidad; `instantiatePrefab` exige recursos preparados. Una preparación pendiente; el propietario valida y registra referencias antes de instanciar. El catálogo admite hasta 1.000 documentos, 2 MiB por archivo, 8 MiB agregados y 10.000 nodos de plantilla. Sólo componentes compatibles y nodos GLB nativos completos, sin hijos authored propios; controladores de cámara con referencias locales. Cada instancia tiene GUID propios. Los recursos no usados se liberan entre escenas. Las celdas GLB elegibles también salen de GPU dentro de la misma escena por residencia espacial. El GLB monolítico se descarga completo inicialmente y sus datos CPU preparados permanecen mientras vive la plantilla; no es streaming HTTP por rangos. No se convierte automáticamente una escena plana en una referencia nativa particionada ni se mezclan ambas representaciones incompatibles del mismo recurso residente.

**Audio e Inspector.** `this.engine.audio.playClip(actant)`, `stopClip(actant)` y `setClipBusVolume(bus, volume)` envían estado/órdenes authored al único propietario Web Audio con `remoteAudio:true`; hasta 256 comandos por lote, no PCM ni nodos nativos. La reproducción requiere contexto desbloqueado mediante gesto. El paso manual no inicia sonido. `session.inspectActant(guid)` consulta el World autoritativo independientemente del render; devuelve `actant:null` si no existe. `session.editActant(guid,{position,rotation,scale,enabled})` sólo permite ediciones transitorias de hojas rígidas seguras en pausa; el Inspector de ejecución de Play utiliza esta API. No modifica el archivo authored ni avanza el Clock.

**Integración de bajo nivel.** `SimulationWorker.openScene` recibe `simulationDocument` y `simulationOptions` de `createWorkerScenePresentation`. Enlazar `bindTargets(client.targets, client.poses, client.morphs)`, reconciliar cada revisión antes de aplicar snapshots/audio y cerrar con los retiros GPU completados. La sesión del motor automatiza el contrato completo y es la vía recomendada. Sólo existe el protocolo revisionado; los selectores antiguos de layout fijo y matrices globales de descendientes nativos se retiraron en 0.9.147. No se eliminan validaciones, protecciones de identidad, variantes de calidad ni pruebas de referencia.

## Alcance pendiente y objetivos de calidad

La prioridad es completar una base profesional y estable, no acumular efectos o sistemas sin pruebas. Quedan abiertos: integración completa de gameplay y animación, UI táctil personalizable, pinch-to-zoom y control de cámara por gamepad, transiciones y cámaras avanzadas, navegación/avoidance, ampliación de herramientas de bake y exportación de juegos, UI de juego, audio de música por streaming, certificación de sesiones largas y móviles, y recuperación completa de device lost. Animaciones automáticas Idle/Walk/Run/Jump, Root Motion e IK están pospuestos. La ejecución directa de scripts externos y los prefabs vinculados/overrides requieren autorización explícita. La distribución en un único JS minificado con workers embebidos y BUILD.bat está pendiente de autorización de una herramienta de compilación; las dos entradas actuales siguen cargando ES Modules. Path Tracing Baker, efectos avanzados de GI, WebGL fallback y otras aspiraciones no se anuncian como disponibles.

Objetivos de rendimiento (no garantías): 30 FPS sostenidos en móvil modesto, 60 FPS en hardware moderno y 60 FPS o más en PC, con resolución, escena, perfil y presupuesto especificados. Las pruebas CPU o con comandos simulados no certifican el rendimiento WebGPU real. Los resultados de aceptación se documentan en CHANGELOG y los checkpoints.

## Organización del proyecto

| Ruta | Responsabilidad |
| --- | --- |
| `src/xactoraengine.global.js` | Entrada clásica opcional; expone la misma clase pública y la Promise de carga. |
| `src/core/` y `src/engine.js` | ECS, identidad, Transform, codec, entrada, cámara, reloj y coordinación del runtime. |
| `src/renderer/`, `src/gpu/` | Renderer WebGPU, recursos, shaders, iluminación, post y profiling. |
| `src/assets/`, `src/streaming/` | Importadores, trabajos de preparación y residencia visual. |
| `src/physics/` | Física, formas, solver, consultas y streaming físico. |
| `src/animation/`, `src/audio/` | Animación, morph, skinning coordinado, audio y ciclo de vida. |
| `editor/` | Interfaz de autoría y gestión del proyecto. |
| `tools/` | Servidor local, validación y herramientas de preparación. |
| `editor/audits/` | Diagnósticos técnicos independientes y fixtures de pruebas; accesibles desde Ayuda. |
| `tests/` | Pruebas funcionales, unitarias y de regresión. |
| `docs/` | Contratos, alcance y evidencia técnica. |

## Desarrollo, documentación y validación

```bash
npm test
npm run check
```

**Validación multihilo:** Ayuda → Laboratorio Unified Update → Ejecutar todas las pruebas → Descargar informe JSON. Mantener la pestaña visible y utilizar el servidor estándar iniciado con `START.bat`. El informe incluye CPU, GPU, bloqueo del hilo principal, paridad de escenas, cancelación HTTP GLB, retirada de celdas y comparación Main/Worker.

Las pruebas de integración del editor en `tests/editor-dom.py`, `tests/editor-assets-layout.py` y `tests/editor-virtual-layout.py` requieren un entorno de pruebas con Python y Playwright/Chromium ya disponible; no son dependencias de runtime. Ejecutar también las auditorías nativas desde el editor o sus páginas de diagnóstico con hardware WebGPU real.

- [AGENTS.md](AGENTS.md) y [reglas de código](docs/CODING_RULES.md): normas obligatorias, autorización, rendimiento y auditoría.
- [Coordenadas](docs/COORDINATES.md), [arquitectura](docs/ARCHITECTURE.md), [escenas](docs/SCENES_093.md) y [contrato de proyectos y runtime](docs/EDITOR_0962.md): contratos y evolución del runtime.
- [LOD e impostores](docs/LOD_IMPOSTORS.md), [world streaming](docs/WORLD_STREAMING_ARCHITECTURE.md), [física regional](docs/PHYSICS_STREAMING.md), [lightmaps](docs/LIGHTMAPS.md) y [postprocesado](docs/POSTPROCESSING.md): diseño, API y restricciones por subsistema.
- [Controladores de cámara](docs/EDITOR_0958.md) y [colisiones de cámara](docs/EDITOR_0959.md): contrato de gameplay.
- [Autoguardado de proyecto y menú de jerarquía](docs/EDITOR_0963.md), [búsqueda](docs/EDITOR_0964.md) y [controles y ramas](docs/EDITOR_0965.md): contratos de autoría.
- [Checkpoint 0.9.158](docs/EDITOR_09158.md) y [continuidad](docs/CONTINUITY_09158.md): diagnóstico GPU e instrumentación de escalabilidad; validación física pendiente.
- [Checkpoint 0.9.157](docs/EDITOR_09157.md) y [continuidad](docs/CONTINUITY_09157.md): reutilización de scratch físico y seguimiento incremental de instancias; validación física aprobada posteriormente en Lenovo.
- [Checkpoint 0.9.156](docs/EDITOR_09156.md) y [continuidad](docs/CONTINUITY_09156.md): pacing Worker por fase rAF, diagnóstico ABBA y validación física Lenovo aprobada posteriormente.
- [Checkpoint 0.9.155](docs/EDITOR_09155.md) y [continuidad](docs/CONTINUITY_09155.md): edición JSON authored, Markdown/TXT, dependencias de scripts y separadores activos durante Play.
- [Checkpoint 0.9.154](docs/EDITOR_09154.md) y [continuidad](docs/CONTINUITY_09154.md): parejas de delimitadores, edición multilenguaje y diagnóstico automático.
- [Checkpoint 0.9.153](docs/EDITOR_09153.md) y [continuidad](docs/CONTINUITY_09153.md): paleta legible, iconos y menús contextuales por espacio.
- [Checkpoint 0.9.152](docs/EDITOR_09152.md) y [continuidad](docs/CONTINUITY_09152.md): espacio Scripts contextual y suspensión de espacios inactivos.
- [Checkpoint 0.9.151](docs/EDITOR_09151.md) y [continuidad](docs/CONTINUITY_09151.md): consolidación del editor sin cambios de runtime.
- [Checkpoint 0.9.150](docs/EDITOR_09150.md) y [continuidad](docs/CONTINUITY_09150.md): toolbar exclusiva de juego y bloqueo de autoría.
- [Checkpoint 0.9.149](docs/EDITOR_09149.md) y [continuidad](docs/CONTINUITY_09149.md): mejoras de viewport y diagnóstico.
- [Checkpoint 0.9.148](docs/EDITOR_09148.md) y [continuidad](docs/CONTINUITY_09148.md): Worker como único runtime de juego, contratos y pruebas.
- [Checkpoint 0.9.146](docs/EDITOR_09146.md): integración espacial y evidencia interna previa a la validación física.
- [Roadmap 1.0](docs/ROADMAP_1_0.md), [plan maestro](docs/MASTER_PLAN.md) y [decisiones del proyecto](docs/PROJECT_DECISIONS_HISTORY.md): alcance, contratos y objetivos.
- [CHANGELOG.md](CHANGELOG.md): historial de cambios y checkpoints anteriores. La documentación histórica puede describir técnicas sustituidas; prevalece el contrato vigente.
- [Terceros y atribuciones](docs/THIRD_PARTY.md).

El Inspector de assets organiza los materiales en secciones plegables, muestra metadatos de geometría fuente e imágenes automáticamente y permite orbitar/zoom con el mouse (doble clic restablece). Las acciones de recarga, reemplazo y movimiento de texturas están en el menú contextual Assets, no en el Inspector. No hay controles ficticios de sampler por textura.
