# Xactora Engine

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
| ECS y escena | Actantes con GUID persistente, componentes habilitables, Transform jerárquico, consultas y ciclo de vida; reloj fijo y presentación; serialización JSON v1/v2 con referencias a assets. |
| Render | Forward+ agrupado, PBR HDR lineal, render graph, instancing GPU, draws indirectos, frustum culling, Hi-Z opcional, materiales opacos, mask y blend con ordenamiento compatible. |
| Iluminación | Luces ambientales, direccionales, puntuales y spot; caché de sombras, filtrado PCF y opciones CSM/PCSS; IBL HDR, SH difuso y probes locales; iluminación estática y mixta con lightmaps/atlas y política autobake cuando corresponde. |
| Postprocesado | Tone mapping Linear/None, Reinhard, ACES aproximado, Neutral y AgX aproximado; exposición manual/automática, SSAO, bloom, streak anamórfico, lens flare, viñeta, color grading, LUT 3D y AA espacial/sharpening opcionales. |
| Entorno | Cielo e iluminación ambiental, viento, vegetación deformable, niebla, lluvia y salpicaduras locales, humedad, película de agua en materiales, nieve, nubes procedurales y agua opaca visual. |
| Geometría | LOD por tamaño proyectado, perfiles configurables, generación de LOD para mallas elegibles mediante workers, impostores compartidos, instancing de geometría rígida y animada compatible. |
| Mundo abierto | Streaming visual regional, partición de GLB estáticos elegibles, HLOD exacto y simplificado conservador, LOD de terreno, prioridad de visibilidad, cancelación de trabajos, floating origin XZ y streaming físico por anclas independientes. |
| Animación | Importación de skins, clips y morph targets GLB; GPU skinning, morph GPU, animadores, blending, blend trees 1D/2D, máquinas de estados, retargeting offline y políticas LOD de geometría/animación. |
| Física | Rigidbodies estáticos/dinámicos, colisiones y barridos, colliders AABB/esfera/OBB/compound/convex/trimesh según restricciones, heightfields, capas/máscaras, triggers, sleeping, dinámica y joints limitados; consultas raycast y sphere cast. |
| Gameplay | Character Controller independiente, movimiento físico de IA o jugador, gravedad, salto, suelo, escalones y pendientes; teclado y gamepad estándar opt-in, movimiento relativo a cámara opcional. |
| Cámaras | Camera para proyección; Camera Controller independiente con ocho modos, target explícito por GUID y prevención opcional de obstáculos en tercera persona y órbita. |
| Audio | Web Audio nativo, AudioSource/AudioListener, audio espacial, volumen, loop, buses master/music/sfx/voice y presupuesto acumulativo de voces y PCM activo. |
| Scripts | Clases de confianza registradas explícitamente, hooks initialize/onEnable/fixedUpdate/update/onDisable/destroy; vinculación por asset en editor, sin ejecución implícita de JavaScript importado. |
| Recursos | Ownership de buffers/texturas, reutilización de mallas y materiales, admisión de importaciones, mips y residencia de texturas, formatos GPU según soporte, liberación y cancelación. |
| Diagnóstico | Estadísticas CPU/GPU, timestamps según capacidades, métricas de culling/LOD/triángulos/sombras/instancias, presupuestos y auditorías funcionales y de ciclo de vida. |

### Render e iluminación escalables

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

Para Third Person y Orbit, el SphereCast opcional usa colliders físicos actuales, incluyendo cuerpos movidos y tiles residentes. La cámara retrae la distancia al detectar obstáculos y recupera distancia gradualmente; una zona física no cargada no se interpreta como vacía. No se resuelve todavía toda penetración inicial ni se garantiza continuidad de la trayectoria entre poses. Para configurar las anclas y el radio de residencia, ver [`docs/PHYSICS_STREAMING.md`](docs/PHYSICS_STREAMING.md). Las cámaras de juego sólo actualizan su controlador durante simulación. Se conserva la lectura del seguimiento legacy para escenas anteriores sin controlador explícito.

## Editor visual

El editor es una aplicación de autoría separada del runtime. Trabaja sobre el ECS y el renderer reales, con proyectos externos en disco.

- Proyectos con `project.json`, `assets/` y `scenes/`; IDs persistentes, rutas relativas y manifiesto de dependencias de la escena derivado de las referencias authored.
- Jerarquía de actantes, escenas, búsqueda y virtualización de listas; Inspector de componentes con catálogos virtualizados, edición de propiedades, reparentado, duplicación y eliminación.
- Viewport 3D con navegación RMB+WASD, gizmos, selección AABB, grilla métrica, cursor de autoría ocultable, maximización y HUD de rendimiento recuperable desde Ver.
- Interfaz adaptable, temas Ice/Matrix/Graphite, tipografía del sistema, halo CSS, español/inglés y preferencias locales.
- Biblioteca de assets con carpetas, vistas de iconos/detalle, previews PBR y animados, caché binaria; importación de GLB rígidos y animados, mallas, materiales, texturas, audio y scripts vinculables. Conservación del original GLB y extracción referenciada de subassets, sin duplicar binarios innecesariamente.
- Materiales `.mat` persistentes, mapas PBR y edición compartida, gestión de referencias y recursos; reimportación GLB compatible con estructura existente.
- Selección y transporte de clips, play/pause/restart/stop, seek y navegación de preview; estados temporales de animación no se escriben como configuración authored.
- Prefabs como plantillas de jerarquías independientes, creación de nuevas copias con GUIDs propios, edición explícita de plantillas. Prefabs vinculados y overrides pospuestos.
- Autoguardado FIFO, historial Undo/Redo, escritura de escena atómica por archivo, indicadores de guardado y validación de documentos antes de reconstruir.
- Play/Pause/Resume/Stop con checkpoint de escena, física y scripts registrados sólo durante simulación, restauración de la jerarquía authored y GUIDs al detener. No es un sandbox de scripts ni una transacción global de todo el runtime.
- Auditorías centralizadas en Ayuda, incluida validación WebGPU nativa en equipos compatibles.

## Inicio rápido

Requisitos: Node.js 20 o superior para el servidor de desarrollo y un navegador con WebGPU habilitado y adaptador compatible. No se necesita instalar paquetes npm para ejecutar el proyecto. Usar localhost o HTTPS, no `file://`.

En Windows, extraer el ZIP completo y ejecutar `START.bat`. Abre el editor en **http://127.0.0.1:8918/editor/**.

En cualquier plataforma, desde la carpeta del motor:

```bash
node tools/server.js --open
```

Alternativamente, `npm start` utiliza el puerto 8080 sin apertura automática; abrir `http://127.0.0.1:8080/editor/`. Los examples están disponibles en `/examples/`. El puerto puede configurarse mediante `PORT`, pero las preferencias de LocalStorage corresponden al origen de cada puerto. Si el puerto habitual está ocupado, detener el servidor anterior antes de abrir la versión nueva. Crear o abrir un proyecto válido para iniciar la autoría. Los proyectos no deben almacenarse dentro de los archivos de distribución del motor.

### Uso del runtime desde JavaScript

```js
import { Engine, boxGeometry } from './src/engine.js';

const engine = await Engine.create(document.querySelector('canvas'));
const mesh = engine.renderer.createMesh(boxGeometry());
const material = engine.renderer.createMaterial({ roughness: 0.6 });
const floor = engine.createEntity('Floor');
floor.transform.setPosition(0, -0.5, 0).setScale(20, 1, 20);
floor.addComponent('render', { mesh, material });
floor.addComponent('collider', { type: 'box' });
const player = engine.createEntity('Player');
player.transform.setPosition(0, 1, 0);
player.addComponent('character', { playerInput: true, cameraRelative: true });
const camera = engine.createEntity('Camera');
camera.addComponent('camera', { fov: 60, near: 0.1, far: 1000 });
camera.addComponent('cameraController', {
    mode: 'thirdPerson', target: player.guid, distance: 5,
    height: 2, lookHeight: 1, collision: true, collisionRadius: 0.2
});
engine.camera = camera;
const light = engine.createEntity('Sun');
light.addComponent('light', { type: 'directional', direction: [-1,-1,-1], intensity: 3, castShadows: true });
engine.start();
```

Usar los setters de Transform y `updateComponent` para que los sistemas observen los cambios. La entrada requiere foco del canvas. Para NPC, usar `engine.physics.setCharacterMove(actante,x,z)` y `engine.physics.jump(actante)`; no se requiere Camera Controller. Consultar los contratos específicos antes de configurar streaming, scripts o iluminación baked.

## Alcance pendiente y objetivos de calidad

La prioridad es completar una base profesional y estable, no acumular efectos o sistemas sin pruebas. Quedan abiertos: integración completa de gameplay y animación, control táctil jugable, control de cámara por gamepad, transiciones y cámaras avanzadas, navegación/avoidance, herramientas de bake y exportación de juegos, UI de juego, audio de música por streaming, certificación de sesiones largas y móviles, y recuperación completa de device lost. La ejecución directa de scripts externos y los prefabs vinculados/overrides requieren autorización explícita. Path Tracing Baker, efectos avanzados de GI, WebGL fallback y otras aspiraciones no se anuncian como disponibles.

Objetivos de rendimiento (no garantías): 30 FPS sostenidos en móvil modesto, 60 FPS en hardware moderno y 60 FPS o más en PC, con resolución, escena, perfil y presupuesto especificados. Las pruebas CPU o con comandos simulados no certifican el rendimiento WebGPU real. Los resultados de aceptación se documentan en CHANGELOG y los checkpoints.

## Organización del proyecto

| Ruta | Responsabilidad |
| --- | --- |
| `src/core/` y `src/engine.js` | ECS, identidad, Transform, codec, entrada, cámara, reloj y coordinación del runtime. |
| `src/renderer/`, `src/gpu/` | Renderer WebGPU, recursos, shaders, iluminación, post y profiling. |
| `src/assets/`, `src/streaming/` | Importadores, trabajos de preparación y residencia visual. |
| `src/physics/` | Física, formas, solver, consultas y streaming físico. |
| `src/animation/`, `src/audio/` | Animación, morph, skinning coordinado, audio y ciclo de vida. |
| `editor/` | Interfaz de autoría y gestión del proyecto. |
| `tools/` | Servidor local, validación y herramientas de preparación. |
| `examples/` | Escenas de demostración y diagnósticos técnicos. |
| `tests/` | Pruebas funcionales, unitarias y de regresión. |
| `docs/` | Contratos, alcance y evidencia técnica. |

## Desarrollo, documentación y validación

```bash
npm test
npm run check
```

Las pruebas de integración del editor en `tests/editor-dom.py`, `tests/editor-assets-layout.py` y `tests/editor-virtual-layout.py` requieren un entorno de pruebas con Python y Playwright/Chromium ya disponible; no son dependencias de runtime. Ejecutar también las auditorías nativas desde el editor o los examples con hardware WebGPU real.

- [AGENTS.md](AGENTS.md) y [reglas de código](docs/CODING_RULES.md): normas obligatorias, autorización, rendimiento y auditoría.
- [Coordenadas](docs/COORDINATES.md), [arquitectura](docs/ARCHITECTURE.md) y [escenas](docs/SCENES_093.md): contratos y evolución del runtime.
- [LOD e impostores](docs/LOD_IMPOSTORS.md), [world streaming](docs/WORLD_STREAMING_ARCHITECTURE.md), [física regional](docs/PHYSICS_STREAMING.md), [lightmaps](docs/LIGHTMAPS.md) y [postprocesado](docs/POSTPROCESSING.md): diseño, API y restricciones por subsistema.
- [Controladores de cámara](docs/EDITOR_0958.md) y [colisiones de cámara](docs/EDITOR_0959.md): contrato de gameplay.
- [Roadmap de cierre 1.0](docs/ROADMAP_1_0.md) y [plan maestro](docs/MASTER_PLAN.md): entregables y objetivos pendientes.
- [CHANGELOG.md](CHANGELOG.md): historial de modificaciones y resultados de las versiones. Los checkpoints históricos pueden describir comportamientos ya superados; aplicar siempre el contrato vigente.
- [Terceros y atribuciones](docs/THIRD_PARTY.md).
