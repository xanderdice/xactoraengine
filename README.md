# Xactora Engine

<img src="editor/xactoraengine.webp" alt="Logo de Xactora Engine" width="180">

Motor 3D y editor visual para crear juegos y experiencias interactivas en la web. Diseñado para mundos abiertos, escenas densas y personajes animados, con calidad visual escalable desde dispositivos móviles modestos hasta PC de alto rendimiento.

**JavaScript ES Modules · WebGPU · WGSL · Web Audio API**

Estado: alfa avanzada en desarrollo. No es todavía una versión estable 1.0 ni una certificación de calidad AAA o rendimiento móvil. La versión de distribución está en [`package.json`](package.json). Las capacidades de runtime descritas aquí no implican que todas estén expuestas como controles de autoría en el editor.

## Principios de diseño

- Máxima calidad. Mínima complejidad. Cero redundancia injustificada.
- Núcleo independiente del editor y de las demos: las optimizaciones benefician a cualquier escena compatible.
- Una sola representación del mundo, una política de recursos, un reloj y un codec de escenas. Composición de actantes y componentes, no jerarquías complejas de clases.
- Simulación física, animación lógica y streaming físico independientes de la visibilidad gráfica.
- Capacidades nativas de la plataforma, sin TypeScript ni dependencias npm obligatorias. Detección de soporte WebGPU real, presupuestos y perfiles adaptativos; no asumir disponibilidad de extensiones GPU.
- Coordenadas LH tipo Unity: X+ derecha, Y+ arriba, Z+ delante; metros y radianes en el núcleo. GLB y Web Audio adaptan sus convenciones en sus respectivas fronteras.

## Capacidades del motor

| Área | Capacidades disponibles |
| --- | --- |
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
| Audio | Web Audio nativo, AudioSource/AudioListener, audio espacial, volumen, loop, buses master/music/sfx/voice y presupuesto acumulativo de voces y PCM activo. |
| Scripts | Clases de confianza registradas explícitamente; Unified Update experimental: `onUpdate()` sin argumentos, `this.dt`, `this.actant`, `onInitialize/onEnable/onDisable/onDestroy`, frecuencia individual opcional. Sin callbacks legacy. Vinculación por asset en editor, sin ejecución implícita de JavaScript importado. |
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

Para Third Person y Orbit, el SphereCast opcional usa colliders físicos actuales, incluyendo cuerpos movidos y tiles residentes. La cámara retrae la distancia al detectar obstáculos y recupera distancia gradualmente; una zona física no cargada no se interpreta como vacía. No se resuelve todavía toda penetración inicial ni se garantiza continuidad de la trayectoria entre poses. Para configurar las anclas y el radio de residencia, ver [`docs/PHYSICS_STREAMING.md`](docs/PHYSICS_STREAMING.md). Las cámaras de juego sólo actualizan su controlador durante simulación. Se conserva la lectura del seguimiento legacy para escenas anteriores sin controlador explícito. La cámara de gameplay publica su pose al final del paso fijo, después de física; el movimiento relativo usa la última vista completa de simulación. Con `interpolatePhysics:true`, el vuelo utiliza interpolación TRS y el seguimiento de targets interpolados se resuelve visualmente sin escribir estado de gameplay ni consumir input. Con escala temporal cero, el controlador de gameplay no avanza; la cámara de autoría sigue independiente. El modo normal no requiere Worker. Ver [checkpoint 0.9.116](docs/EDITOR_09116.md) para pruebas, costes y límites.

## Editor visual

El editor es una aplicación de autoría separada del runtime. Trabaja sobre el ECS y el renderer reales, con proyectos externos en disco.

- Proyectos con `<nombre>.xac` (JSON), `assets/` y `scenes/`; apertura y conservación de `project.json` legacy sin migración automática; IDs persistentes, rutas relativas y manifiesto de dependencias de la escena derivado de las referencias authored.
- Jerarquía de actantes con menú contextual en cascada (crear hijos por categoría, expandir/contraer ramas, copiar/pegar dentro del proyecto, duplicar y eliminar), mismo menú de creación desde el botón +; búsqueda inteligente configurable por nombre, tipo de componente, nombre de script, tags y GUID con menú flotante que conserva el espacio del árbol; pestaña Escenas con proyecto padre, escenas hijas e Inspector de propiedades con autoguardado e indicador de disco; virtualización de listas; Inspector de componentes con catálogos virtualizados, edición de propiedades, reparentado, duplicación y eliminación.
- Viewport 3D con navegación RMB+WASD, gizmos, selección AABB, grilla métrica, cursor de autoría ocultable, maximización y HUD de rendimiento recuperable desde Ver.
- Interfaz adaptable, temas Ice/Matrix/Graphite, tipografía del sistema, halo CSS, interruptores booleanos nativos con estilo compartido, español/inglés y preferencias locales.
- Selección incremental de filas de jerarquía y assets, edición TRS sin reconstruir paneles, selector virtualizado compartido de texturas, materiales, modelos GLB, mallas, audio, scripts, prefabs y actantes, muestras de texturas asignadas y selectores cuadrados de color sRGB con edición lineal numérica y HDR, y cola acotada de previsualizaciones de fondo.
- Biblioteca de assets con carpetas, vistas de iconos/detalle, previews PBR y animados, caché binaria; importación de GLB rígidos y animados, mallas, materiales, texturas, audio y scripts vinculables. Conservación del original GLB y extracción referenciada de subassets, sin duplicar binarios innecesariamente.
- Materiales `.mat` persistentes, mapas PBR y edición compartida, gestión de referencias y recursos; reimportación GLB compatible con estructura existente. Al importar GLB, se conserva el GUID/identificador authored si existe, o el ID persistente de asset si no existe; los descriptores vinculan las primitivas a los `.mat`. Se extraen valores por defecto, propiedades glTF, extensiones y metadatos de texturas en una sección de procedencia independiente de los valores PBR activos. Specular (KHR_materials_specular) y Specular Glossiness (KHR_materials_pbrSpecularGlossiness) comparten el PBR WGSL; otras extensiones y configuraciones UV/sampler no soportadas se conservan como datos. El .mat es la autoridad: al abrir una escena se resuelven sus materiales por ID y se actualiza su manifest derivado únicamente si cambió. Las escenas cerradas se sincronizan al abrirlas. El Inspector evita guardados de material sin cambios efectivos. Los materiales residentes sólo conservan la receta gráfica; la procedencia GLB se conserva en disco y se consulta al inspeccionar el archivo. La reimportación GLB explícita y compatible restablece los .mat conservando identidades.
- Selección y transporte de clips, play/pause/restart/stop, seek y navegación de preview; estados temporales de animación no se escriben como configuración authored.
- Prefabs como plantillas de jerarquías independientes, creación de nuevas copias con GUIDs propios, edición explícita de plantillas. Prefabs vinculados y overrides pospuestos.
- Vista de autoría independiente por escena: posición y rotación del viewport en `editorViewport` dentro del JSON de escena; recuperación al abrir, guardado automático por gesto o ráfaga de rueda, sin historial ni cámara runtime. Escenas antiguas sin metadata usan la vista predeterminada.
- Autoguardado FIFO, historial Undo/Redo acotado, generación directa de la escena v2 sin construir un documento v1 intermedio, reutilización del JSON de transacción en la solicitud de guardado, comprobación de tamaño UTF-8 sin asignación de Blob cuando el límite está garantizado, escritura de escena atómica por archivo, indicadores de guardado y validación de documentos antes de reconstruir.
- La navegación de autoría (RMB + WASD/Q/E) usa el delta CPU no escalado del Clock antes de la admisión gráfica, no la cadencia de presentación. Sólo registra su consumidor durante el gesto; guarda la pose del viewport con el flujo existente. No necesita un Worker exclusivo para la cámara ni ejecuta scripts de gameplay durante edición.
- Play en viewport (predeterminado) o nueva pestaña reutiliza el mismo paquete/runtime de exportación en un origen loopback temporal de sólo lectura; permite ejecutar scripts authored sin acceso directo a la API de autoría. El viewport suspende el loop del editor y Stop conserva la escena original. Depuración local registrada mantiene el checkpoint existente. Multihilo experimental seleccionable para escenas compatibles de topología fija, incluidos scripts de confianza con la cabecera estándar del editor o imports nativos relativos. El empaquetador adapta únicamente el primer import exacto de `Script` desde `xactora` en la copia Worker; no modifica el archivo de autoría ni implementa un compilador general. Los módulos se registran solamente en el contexto de simulación elegido. El runtime separa el manifiesto gráfico ya preparado del documento headless. No es modo automático ni sandbox universal. Ver [checkpoint 0.9.131](docs/EDITOR_09131.md).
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

La clase principal se llama `xactoraengine` (minúsculas). Ambos métodos de carga utilizan exactamente el mismo núcleo ES Modules. La inicialización de WebGPU es asíncrona: crear la instancia con `new` no solicita recursos GPU hasta llamar a `init`. El canvas debe existir antes de inicializar. Servir la carpeta `src/` completa por HTTP/HTTPS, respetando sus rutas relativas (incluidos los workers).

#### Opción A — ES Modules (import)

```html
<canvas id="game" tabindex="0"></canvas>
<script type="module">
    import { xactoraengine, boxGeometry } from './src/engine.js';
    var xactora = new xactoraengine();
    await xactora.init(document.querySelector('#game'));
    // Crear la escena y llamar a xactora.start().
</script>
```

También puede usarse la forma abreviada `const xactora = await xactoraengine.create(canvas, options)`. La antigua exportación `Engine` permanece como alias de compatibilidad; no es otra clase.

#### Opción B — Script clásico, sin imports en la aplicación

```html
<canvas id="game" tabindex="0"></canvas>
<script src="./src/xactoraengine.global.js"></script>
<script>
    xactoraengineReady.then(async ({ boxGeometry }) => {
        var xactora = new xactoraengine();
        await xactora.init(document.querySelector('#game'));
        // Crear la escena y llamar a xactora.start().
    }).catch(console.error);
</script>
```

La entrada clásica carga los módulos nativos mediante `import()` interno y expone `window.xactoraengine`. `xactoraengineReady` es una Promise que se resuelve con las exportaciones del módulo (incluidas las utilidades como `boxGeometry`). Esperarla antes de construir la instancia; la carga de `<script>` por sí sola no garantiza que la clase ya esté disponible. Cargar la entrada varias veces reutiliza la misma Promise. No hay bundle duplicado, build obligatorio ni dependencia externa. La entrada ES Modules no instala variables globales.

#### Ejemplo de escena

Después de inicializar `xactora` mediante cualquiera de los métodos anteriores y obtener `boxGeometry`, ejecutar el siguiente código dentro del mismo módulo o callback:

```js
const mesh = xactora.renderer.createMesh(boxGeometry());
const material = xactora.renderer.createMaterial({ roughness: 0.6 });
const floor = xactora.createActant('Floor');
floor.transform.setPosition(0, -0.5, 0).setScale(20, 1, 20);
floor.addComponent('render', { mesh, material });
floor.addComponent('collider', { type: 'box' });
const player = xactora.createActant('Player');
player.transform.setPosition(0, 1, 0);
player.addComponent('character', { playerInput: true, cameraRelative: true });
const camera = xactora.createActant('Camera');
camera.addComponent('camera', { fov: 60, near: 0.1, far: 1000 });
camera.addComponent('cameraController', {
    mode: 'thirdPerson', target: player.guid, distance: 5,
    height: 2, lookHeight: 1, collision: true, collisionRadius: 0.2
});
xactora.camera = camera;
const light = xactora.createActant('Sun');
light.addComponent('light', { type: 'directional', direction: [-1,-1,-1], intensity: 3, castShadows: true });
// Opcional para juegos táctiles; mantiene la API de teclado y gamepad.
xactora.input.setTouchControls(true);
xactora.start();
```

`init(canvas, options)` devuelve la misma instancia al completarse. `create(canvas, options)` usa esa misma inicialización. Esperar la Promise antes de utilizar el motor o disponerlo; un fallo de inicialización se propaga y libera el dispositivo adquirido. Para un nuevo arranque después de disponer o de un fallo, crear una nueva instancia. `await xactora.dispose()` libera los recursos.

Usar los setters de Transform y `updateComponent` para que los sistemas observen los cambios. La entrada requiere foco del canvas. Para NPC, usar `xactora.physics.setCharacterMove(actante,x,z)` y `xactora.physics.jump(actante)`; no se requiere Camera Controller. Consultar los contratos específicos antes de configurar streaming, scripts o iluminación baked.

### Entrada táctil de gameplay

`xactora.input.setTouchControls(true)` habilita gestos en el canvas enfocable (`tabindex="0"`); `false` los desactiva, limpia las entradas y restaura su estilo `touch-action` previo. El editor los habilita durante Play y los deshabilita en Pause/Stop. No se captura el resto de la página.

| Zona del canvas | Gesto y efecto |
| --- | --- |
| Mitad izquierda | Stick flotante: arrastrar desde el punto inicial para movimiento analógico en X/Z. |
| Mitad derecha, excepto esquina de salto | Arrastrar para orientar cámaras Free Fly, WASD Fly, First Person, Third Person u Orbit. |
| Último 25% de ancho y alto (esquina inferior derecha) | Pulsación de salto en personajes con `playerInput:true`. |

Se mantienen roles por contacto, incluso si el dedo cruza otra zona; un dedo por rol, con hasta tres contactos simultáneos. El teclado tiene prioridad de movimiento, luego el stick táctil activo, luego el gamepad. Free Fly y WASD Fly consumen el movimiento para la cámara; los modos con target no lo consumen. En móvil WASD Fly admite gestos sin botón derecho; con mouse conserva su regla original. Fixed, Top Down y Look At no consumen el arrastre de vista. No hay pinch, vuelo vertical táctil ni HUD de juego personalizable todavía. El editor muestra guías no interactivas en dispositivos con puntero grueso. El consumidor puede diseñar su propia interfaz usando punteros crudos con los gestos integrados desactivados.

### Escenas en runtime, NPC y tags

```js
// assets: Map de referencias ya resueltas por la aplicación.
const level = await xactora.scenes.loadURL('./scenes/Main.json', { assets });
const extra = xactora.scenes.load(otherDocument, { assets, additive: true });
xactora.scenes.unload(extra);
const npc = xactora.createActant('Guardia');
npc.addComponent('character', { speed: 4 });
npc.addComponent('npc');
npc.tags.add('enemy', 'patrol');
const guards = xactora.root.findByTag(['enemy', 'patrol']);
xactora.physics.setCharacterMove(npc, 0, 1);
```

Scene Manager controla únicamente las raíces que carga; por defecto reemplaza las anteriores, con `additive:true` las conserva. Valida antes de sustituir, mantiene los actantes externos y permite cancelar una lectura pendiente. La aplicación sigue siendo propietaria del registro de recursos compartidos; no carga automáticamente los assets de un proyecto `.xac` ni evalúa JS importado. NPC es un marcador habilitable: excluye input humano en Character Controller, sin añadir IA, rutas o avoidance. Las consultas por tags son sensibles a mayúsculas; argumentos separados son OR y una lista es AND. No se recorren tags por frame.

Pointer Lock se solicita con una acción explícita del usuario y puede fallar por permisos del navegador:

```js
canvas.addEventListener('click', () => {
    xactora.input.requestPointerLock().catch(console.error);
});
// Para salir: xactora.input.exitPointerLock();
```

En Play, el editor ofrece un botón de captura de mouse; Pause/Stop liberan la captura. No se solicita de manera automática al cargar la escena.

### Worker de simulación experimental

El núcleo exporta `SimulationWorker` y reutiliza el único Clock y la fase fija de Unified Update. `SimulationWorker.openScene(document,{moduleURL,startPaused:true})` admite una escena authored v2 acotada. Los scripts de confianza se registran explícitamente mediante `registerSimulationScripts(scripts)` en un módulo del mismo origen; no se cargan módulos a partir de documentos de proyecto. Un Worker no es sandbox. `pause`, `resume`, `step`, `snapshot` y `close` operan sobre el simulador autoritativo. El llamador controla el ciclo de vida; el protocolo admite una solicitud pendiente y devuelve buffers transferibles reutilizables.

Para una escena compatible con recursos ya resueltos, `createWorkerScenePresentation(renderer,document,{assets})` conserva recursos visuales en el renderer y devuelve `simulationDocument` y `simulationOptions` para `openScene` (opción `simulation`). Se enlazan `bindTargets(client.targets,client.poses,client.morphs)`, se aplica cada estado mediante `apply` y se libera mediante `dispose`; el llamador conserva ownership del cliente y los assets. No se ejecuta otro Animator ni se transfieren mallas, materiales o texturas. Los GLB nativos usan una definición lógica por asset (`getGLBSimulationDefinition(model)` en `src/assets/glb-instances.js`), receta de instanciación compartida e identidad estructural por GUID raíz/nodo de origen, sin alterar la persistencia. El Worker publica matrices locales de descendientes nativos, globales de raíces y paletas completas para el SkinningManager existente. Las capacidades nuevas son optativas:

- `remoteInput:true` en opciones de simulación (y en la proyección si se utiliza) permite `client.sendInput(input)` con `Input` nativo o muestras de controles procesados. Se mantienen ejes, se acumulan deltas y se consume el salto como booleano, igual que el Input convencional; foco perdido y pause/resume limpian estado. El protocolo de bajo nivel requiere enviar las muestras explícitamente; la sesión experimental del motor descrita abajo automatiza la captura. Play/export convencionales aún no están conectados.
- `interpolatePhysics:true` habilita `client.visualSnapshot(buffer,alpha?)` para escenas rígidas. El productor usa PhysicsPresentation y la fase del mismo Clock, no avanza gameplay ni extrapola. El snapshot autoritativo sigue disponible y sin cambios. No es interpolación de dos snapshots en el hilo gráfico ni interpola rigs/morph.
- `morph:true` en `getGLBSimulationDefinition(model,{morph:true})` o `createWorkerScenePresentation(renderer,document,{assets,morph:true})` permite pesos morph nativos en la misma captura transferible que matrices y paletas. El renderer consume los pesos calculados en Worker con el MorphState y SkinningManager existentes, sin muestrear el clip localmente. Validado con GLB esquelético y facial nativo, topología fija. No implica soporte general de retarget, grafos authored arbitrarios o morph-only certificado.

- `interpolatePoses:true` en `createWorkerScenePresentation` habilita el muestreo visual esquelético y morph en el consumidor. Se aceptan snapshots exactos mediante `apply`, y `sample(alpha)` usa las dos últimas capturas consecutivas aceptadas, sin pedir otra captura ni avanzar Clock. El protocolo añade TRS locales de los huesos y un indicador de continuidad; las paletas exactas se conservan. Se usan cuaterniones de arco corto y la jerarquía/inverse bind existentes, no interpolación de matrices ni evaluación local de clips. Sólo pistas lineales continuas, matrices externas y activación estables; cortes, saltos de paso, loops, pausa/reanudación, escalas de signo cambiante, STEP/cúbicas y cambios de transformaciones externas conservan el estado exacto. También se admite la combinación optativa descrita a continuación.

- `interpolatePhysics:true` junto con `interpolatePoses:true` habilita movimiento y pose coordinados en una escena GLB compatible. El productor añade un bloque de matrices visuales calculadas por PhysicsPresentation al mismo snapshot exacto; el consumidor usa la fracción `alpha` del productor para interpolar TRS de huesos y morph. No interpola matrices directamente. Requiere estados consecutivos compatibles y pistas lineales; ante saltos, pausa o cambios de matrices sin corrección visual utiliza el estado exacto. Mantiene el modo anterior y aumenta el tamaño del buffer sólo en esta opción. Se ha probado con personaje en movimiento y cámara de seguimiento; no implica soporte universal de animaciones, accesorios ni topología dinámica.

**Sesión experimental del motor (`openWorkerScene`).** Para escenas v2 compatibles, recursos gráficos ya resueltos en `assets` y un motor detenido sin Actantes locales activos:

```js
const session = await engine.openWorkerScene(document, {
    assets, remoteInput: true, interpolatePhysics: true
    // Para GLB skinned compatible: añadir interpolatePoses: true, morph: true si corresponde.
});
await session.resume();
// Pausa y avance manual exacto con escala temporal 1:
await session.pause();
await session.step();
await session.close();
```

No llamar a `engine.start()` mientras la sesión esté abierta. La sesión crea el Worker y la proyección, vincula sus identidades y utiliza un único rAF para capturar Input y presentar mediante AdaptiveQuality/renderer y la cola GPU existentes. El Clock convencional permanece inactivo (sus parámetros se copian al único Clock autoritativo del Worker); `session.timing`/`engine.time` exponen el informe remoto, con `fixedTime` como tiempo simulado. El límite de FPS y la admisión GPU se evalúan antes de solicitar matrices: `exchange` agrupa input y snapshot, o sólo input/tiempo (`capture:false`) sin transferir el buffer para una imagen descartada. Una solicitud en vuelo; el cierre ordenado espera la solicitud y ejecuta lifecycle remoto. `engine.stop()` es aborto inmediato de esta ruta experimental; `session.close()` es el cierre normal. Pausar/reanudar limpia input; ocultar la pestaña solicita pausa y requiere reanudar explícitamente. El `setTimeScale` se configura antes de abrir la sesión; `setFPS` sigue operando sobre la presentación. No se ejecutan los callbacks locales `frameSystems`/`fixedSystems`, el streaming o el audio del modo convencional durante la sesión. Esta modalidad no implica una migración automática ni otra API de gameplay definitiva.

Estas capacidades son experimentales; manifiestos de recursos, audio remoto, cambios de topología, streaming, clips retargeted, interpolación de movimiento/pose fuera del alcance continuo validado, integración del ciclo Play/export y activación adaptativa siguen pendientes. El modo convencional permanece por defecto. Consultar el [checkpoint y límites](docs/EDITOR_09128.md). El laboratorio Unified Update reúne las comprobaciones en un informe único.

## Alcance pendiente y objetivos de calidad

La prioridad es completar una base profesional y estable, no acumular efectos o sistemas sin pruebas. Quedan abiertos: integración completa de gameplay y animación, UI táctil personalizable, pinch-to-zoom y control de cámara por gamepad, transiciones y cámaras avanzadas, navegación/avoidance, herramientas de bake y exportación de juegos, UI de juego, audio de música por streaming, certificación de sesiones largas y móviles, y recuperación completa de device lost. Animaciones automáticas Idle/Walk/Run/Jump, Root Motion e IK están pospuestos. La ejecución directa de scripts externos y los prefabs vinculados/overrides requieren autorización explícita. La distribución en un único JS minificado con workers embebidos y BUILD.bat está pendiente de autorización de una herramienta de compilación; las dos entradas actuales siguen cargando ES Modules. Path Tracing Baker, efectos avanzados de GI, WebGL fallback y otras aspiraciones no se anuncian como disponibles.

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

Las pruebas de integración del editor en `tests/editor-dom.py`, `tests/editor-assets-layout.py` y `tests/editor-virtual-layout.py` requieren un entorno de pruebas con Python y Playwright/Chromium ya disponible; no son dependencias de runtime. Ejecutar también las auditorías nativas desde el editor o sus páginas de diagnóstico con hardware WebGPU real.

- [AGENTS.md](AGENTS.md) y [reglas de código](docs/CODING_RULES.md): normas obligatorias, autorización, rendimiento y auditoría.
- [Coordenadas](docs/COORDINATES.md), [arquitectura](docs/ARCHITECTURE.md), [escenas](docs/SCENES_093.md) y [contrato de proyectos y runtime](docs/EDITOR_0962.md): contratos y evolución del runtime.
- [LOD e impostores](docs/LOD_IMPOSTORS.md), [world streaming](docs/WORLD_STREAMING_ARCHITECTURE.md), [física regional](docs/PHYSICS_STREAMING.md), [lightmaps](docs/LIGHTMAPS.md) y [postprocesado](docs/POSTPROCESSING.md): diseño, API y restricciones por subsistema.
- [Controladores de cámara](docs/EDITOR_0958.md) y [colisiones de cámara](docs/EDITOR_0959.md): contrato de gameplay.
- [Autoguardado de proyecto y menú de jerarquía](docs/EDITOR_0963.md), [búsqueda](docs/EDITOR_0964.md) y [controles y ramas](docs/EDITOR_0965.md): contratos de autoría.
- [Checkpoint 0.9.93](docs/EDITOR_0993.md): edición común de componentes y validación por lotes.
- [Checkpoint 0.9.99](docs/EDITOR_0999.md): consulta de referencias declaradas y recursos sin referencias detectadas.
- [Checkpoint vigente 0.9.119](docs/EDITOR_09119.md): separación de preparación GLB CPU, transferencia inicial de rig y paridad de pose experimental.
- [Continuidad 0.9.119](docs/CONTINUITY_09119.md).
- [Checkpoint 0.9.118](docs/EDITOR_09118.md): proyección visual rígida experimental, paridad y límites.
- [Continuidad 0.9.118](docs/CONTINUITY_09118.md).
- [Checkpoint 0.9.117](docs/EDITOR_09117.md): escena authored experimental en Worker.
- [Checkpoint 0.9.116](docs/EDITOR_09116.md): cámara de gameplay independiente de presentación, paridad CPU y regresiones.
- [Continuidad 0.9.116](docs/CONTINUITY_09116.md).
- [Laboratorio temporal consolidado](docs/EDITOR_09114.md): un único laboratorio y un informe JSON descargable.
- [Checkpoint 0.9.113](docs/EDITOR_09113.md): consolidación de pipeline, admisión GPU acotada y diagnóstico A/B, Worker experimental, evaluación diferida.
- [Continuidad 0.9.113](docs/CONTINUITY_09113.md).
- [Checkpoint 0.9.112](docs/EDITOR_09112.md): sincronización de gameplay e interpolación temporal, Worker inicial.
- [Checkpoint 0.9.110](docs/EDITOR_09110.md): API Actant, tasas de Transform, autoría de scripts y exportación autorizada.
- [Checkpoint 0.9.108](docs/EDITOR_09108.md): exportación web autónoma inicial, HUD 2D, configuración táctil, recuperación de escenas y juego Crystal Run; limitaciones y procedimiento.
- [Checkpoint 0.9.107](docs/EDITOR_09107.md): liberar raíces gestionadas destruidas directamente y recuperar cámara de escena superviviente.
- [Checkpoint 0.9.106](docs/EDITOR_09106.md): comparar únicamente recetas derivadas al abrir escenas; conservar validación y sincronización.
- [Checkpoint 0.9.105](docs/EDITOR_09105.md): validación del registro de assets compartida por petición, sin caché persistente.
- [0.9.104](docs/EDITOR_09104.md): restablecimiento individual de propiedades PBR y menú contextual compartido.
- [Checkpoint 0.9.103](docs/EDITOR_09103.md): profiler CPU por sistema.
- [Checkpoint 0.9.102](docs/EDITOR_09102.md): bloqueo de autoría por rama.
- [Checkpoint 0.9.100](docs/EDITOR_09100.md): arrastre directo de texturas a mapas de materiales.
- [Checkpoint 0.9.97](docs/EDITOR_0997.md): arrastre a propiedades y restablecimiento de valores sugeridos.
- [Checkpoint 0.9.96](docs/EDITOR_0996.md): asignación colectiva de referencias mediante el selector existente.
- [Checkpoint 0.9.95](docs/EDITOR_0995.md): ocultación de ramas y bloqueo de selección en viewport.
- [Checkpoint 0.9.94](docs/EDITOR_0994.md): portapapeles de componentes y pegado colectivo.
- [Checkpoint 0.9.92](docs/EDITOR_0992.md): avance individual de frames y resolución de juego fija.
- [Checkpoint 0.9.91](docs/EDITOR_0991.md): gizmos colectivos, jerarquía, snapping y registro CPU.
- [Checkpoint 0.9.90](docs/EDITOR_0990.md): selección múltiple, TRS común, filtro de assets y diagnóstico de rendimiento.
- [Checkpoint 0.9.89](docs/EDITOR_0989.md): consolidación de inspectores y documentación.
- [Checkpoint 0.9.88](docs/EDITOR_0988.md): consolidación del empaquetado de instancias; benchmark, equivalencia y limitaciones.
- [Roadmap de cierre 1.0](docs/ROADMAP_1_0.md) y [plan maestro](docs/MASTER_PLAN.md): entregables y objetivos pendientes.
- [Transacciones e historial](docs/EDITOR_0971.md): contrato de autoguardado y alcance de las mediciones.
- [Invalidación selectiva de previews](docs/EDITOR_0972.md): dependencias de materiales, caché y límites.
- [Muestras de materiales y capturas](docs/EDITOR_0973.md): reutilización raster, colores lineales y comprobación de tamaño JSON.
- [Confirmaciones de materiales y previews](docs/EDITOR_0975.md): no-op de autoría y prioridad visible.
- [Residencia e historial repetido](docs/EDITOR_0977.md): contrato de liberación, prueba de memoria y alcance de las mediciones.
- [Readback de previews y consolidación](docs/EDITOR_0979.md): conversión de píxeles, ownership de filas virtuales y medición de código.
- [Capturas interactivas sin cambios](docs/EDITOR_0980.md): eliminación de capturas redundantes y límites de medición.
- [Carga GLB de análisis único](docs/EDITOR_0981.md): admisión de fuente, preparación de materiales compartidos y límites de medición.
- [Descriptores y propiedad de mips](docs/EDITOR_0982.md): consolidación de lecturas y copias temporales, pruebas sostenidas y límites.
- [Empaquetado GLB y streaming repetido](docs/EDITOR_0983.md): eliminación de temporales, benchmark y prueba de residencia.
- [Transform y asignaciones temporales](docs/EDITOR_0984.md): matrices, benchmark y regresión de previews.
- [Cálculo de poses esqueléticas](docs/EDITOR_0985.md): TRS interleaved, mezclas anidadas y benchmark.
- [Eficiencia y robustez de física](docs/EDITOR_0986.md): impulsos, formas y grilla espacial, benchmark y límites.
- [CHANGELOG.md](CHANGELOG.md): historial de modificaciones y resultados de las versiones. Los checkpoints históricos pueden describir comportamientos ya superados; aplicar siempre el contrato vigente.
- [Terceros y atribuciones](docs/THIRD_PARTY.md).

El Inspector de assets organiza los materiales en secciones plegables, muestra metadatos de geometría fuente e imágenes automáticamente y permite orbitar/zoom con el mouse (doble clic restablece). Las acciones de recarga, reemplazo y movimiento de texturas están en el menú contextual Assets, no en el Inspector. No hay controles ficticios de sampler por textura.
