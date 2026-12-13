# Scene Studio y gizmos nativos — 0.9.5

## Alcance y motivo

0.9.2 había sido prevista para consolidar personajes/animación/gameplay; la migración obligatoria a coordenadas Unity tomó esa versión. **F sigue abierto**, no se considera completado. 0.9.5 responde a la prioridad explícita de herramientas nativas y editor profesional. El motor sigue siendo JavaScript ES Modules + WGSL; Path Tracing Baker pospuesto. No se importa PlayCanvas ni se copia su renderer. El PCSE suministrado (`pcse.zip`) se revisó como referencia: `public/js/gizmo-controller.js`, `component-schema.js`, `scene-manager.js`, `public/index.html`, `public/css/style.css`. Se adoptan el mapa de IDs, inspector por esquema/introspección y estética compacta con acento hielo; se omiten filtros de bloom CSS, scanlines, dependencias y el voluminoso código de aplicación original.

## Gizmos: herramienta del núcleo, no del editor

```js
import { xactoraengine, Gizmos } from './src/engine.js';
const engine = await xactoraengine.create(canvas);
const gizmos = await Gizmos.create(engine.renderer);
gizmos.root = authoredRoot; // subárbol cuyos iconos y picking se consultan
// selección única en esta versión:
gizmos.setSelection(entity);
gizmos.setMode('translate'); // translate, rotate, scale
gizmos.setSpace('world'); // world/local para traslación
// Coordenadas CSS relativas al canvas, no coordenadas del backbuffer.
gizmos.begin(x, y);       // true si empieza arrastre de un handle
gizmos.move(x, y, ctrl); // snap opcional
gizmos.end();            // confirma; cancel() restaura el TRS inicial
// gizmos.pick(x,y) devuelve Entity o null; editor decide la selección.
gizmos.grid = true;
gizmos.icons = true;
gizmos.enabled = false;  // sin dibujo; conserva buffer para reutilización
// gizmos.dispose() libera buffer, grupo y conexión al renderer.
```

- Un módulo `src/renderer/gizmos.js` contiene geometría, proyección/clipping, hit-testing y operaciones de transformación. No usa entidades render duplicadas, mallas de escena auxiliares ni colliders. No cambia el ECS ni el reloj. Renderer/Present únicamente conectan la herramienta opcional: su pasada ocurre después de tone mapping y AA, sobre el mismo output. Una sola pipeline WGSL y un solo draw en condiciones normales, sin compute ni render targets adicionales. Se almacena la profundidad existente solo cuando la herramienta está habilitada o postprocessing ya la necesita. La grilla y el wireframe leen esa profundidad; los controles e iconos van al frente. La pasada está incluida en el conteo de draws; HDR no contiene gizmos. Sin `Gizmos.create` no hay buffers, pipeline, profundidad extra ni scan de autoría; solo comprobaciones opcionales en renderer/present. `dispose` se integra al ciclo de vida del renderer. No se afirma coste CPU/GPU cero de las comprobaciones ni mejora de FPS sin medición.
- X rojo, Y verde, Z azul. Grilla XZ a nivel del suelo, pasos 1/2/5 y cobertura finita centrada en la mirada de cámara; respeta origen flotante horizontal y profundidad. Flechas por eje, planos XY/XZ/YZ de traslación, anillos de rotación, escala por eje y escala uniforme. Iconos cámara/luz, guía truncada de frustum seleccionado, dirección de luces, esfera de alcance puntual y conos spot. Wireframe de selección según caja o esfera de bounds. Hover y arrastre resaltados. Snap relativo: 1 m, 15°, 0,1 factor de escala. La traslación convierte delta mundial a espacio del padre mediante su base afín (incluye escala no uniforme y rotación); rotación edita grados de libertad Euler existentes `Rz*Ry*Rx`, con ray-plane y unwrap o fallback tangente cuando anillo casi de canto. Rotación y escala son locales; se desactiva toggle global en esos modos. Escala respeta signo inicial y evita atravesar cero; una escala inicialmente cero se edita desde inspector. Padres singulares rechazan movimiento cuando no hay solución. Matrices authored conservadas: no se editan con TRS. Camera.target/light.direction explícitos son vectores de mundo con prioridad sobre rotación, indicados en inspector. No se cambia el contrato COORDINATES.
- Picking por iconos (prioridad overlay) y rayos transformados a caja primitiva o esfera local de bounds para las demás mallas. No es pixel/triangle-perfect ni reproduce recorte por alpha, deformación animada o todos los casos de oclusión. No es GPU ID picking; selección única, sin snapping a superficie/vértices ni multi-selection. El módulo puede evolucionar sin reescribir el editor. Límite de 16.384 vértices (512 KiB CPU, GPU dinámico de 4 KiB hasta 512 KiB), reserva para handles seleccionados y truncado conservador de iconos en escenas enormes. Sin allocations de GPU por objeto. El editor no es target móvil de bajo coste; el juego publicado no necesita la capa.

## Estructura profesional del editor

`editor/` separado de src/examples. HTML semántico (`nav`, `section`, `aside`, `footer`, no etiquetas inventadas). Esquema:

```html
<body>
  <header><nav>…</nav></header>
  <main>
    <section id="viewport">
      <aside id="panelentity">…</aside>
      <div id="splitLeft" role="separator" tabindex="0"></div>
      <section id="panelvieport"><canvas id="sceneCanvas"></canvas></section>
      <div id="splitRight" role="separator" tabindex="0"></div>
      <aside id="panelatributes">…</aside>
    </section>
    <section id="scripteditor" hidden>…</section>
  </main>
  <footer>…</footer>
</body>
```

- `main.js`: wiring UI, selección, edición con transacciones y snapshots, input y tabs, sin lógica geométrica duplicada. `session.js`: operaciones de autoría sobre World real. `inspector.js`: controles genéricos, sugerencias UI, sin segundo schema de validación. `navigation.js`: matemáticas de navegación y límites de paneles. `audit.js`: pruebas nativas, separadas del producto. El CSS usa paneles/tablas compactos sin overlays caros ni frameworks. Los dos separadores se arrastran de forma independiente y tienen acceso con flechas de teclado; preservan un viewport mínimo donde el ancho disponible lo permite. Debajo de 620px el layout se apila. El árbol tiene búsqueda, expansión, selección, doble clic encuadrar, creación de hijo, duplicar, borrar y drag/drop reparentado conservando **TRS local**, no posición mundial. La raíz se protege. Los assets de paleta muestran mesh/material compartidos; todavía no es un gestor de proyectos completo.
- Inspector: enumera `entity.components`, `sceneComponentSchemas` y `sceneComponentOptions` exportados por el motor. Inspecciona el tipo actual (boolean, number, string, vector de 2/3/4), muestra selector de referencias compartidas para assets, enum cuando el motor ofrece opciones y color sRGB con valores lineales separados. Las propiedades opcionales aparecen como Añadir; sugerencias son de autoría, no sustituyen defaults efectivos del runtime. `validateSceneComponent` usa el mismo codec del loader, valida propietario y tipo, y solo entonces `Entity.updateComponent`. Al cambiar el esquema o incorporar un nuevo componente compatible, los campos se generan sin tocar la UI; pueden añadirse ayudas opcionales para nuevos tipos semánticos. Valores internos, objetos arbitrarios y componentes sin codec se muestran solo lectura; el guardado rechaza lo que no puede representar, no pierde datos silenciosamente. No serializa scripts arbitrarios ni ejecuta código cargado. El editor puede añadir/quitar los componentes soportados, incluidos cámara, luz, render y collider estático. El panel derecho sincroniza valores durante arrastre sin reconstruir árbol por frame.
- Botón derecho + mouse: yaw/pitch; WASD avance lateral/longitudinal, Q/E altura, Shift 3x, rueda con RMB cambia velocidad y sin RMB hace dolly; F encuadra selección. Usa `engine.input` y `engine.frameSystems` con tiempo no escalado, normaliza movimiento diagonal. W/E/R cambian herramienta solo con canvas enfocado sin RMB; X global/local de traslación; Ctrl snap durante gesto o botón Snap. Esc cancela gesto, blur/visibility cancelan entrada. No se modifica cámara de escena al navegar. Preview de cámara seleccionada desactiva gizmos. Tab Scripts detiene viewport para no renderizar un canvas oculto; vuelve a iniciar al regresar.
- Ctrl+Z/Ctrl+Shift+Z/Ctrl+Y, duplicado Ctrl+D, Delete; snapshots de JSON antes/después, uno por gesto, 24 por stack y hasta 8 Mi caracteres por stack (no garantía de bytes físicos JS). Deshacer/rehacer restaura subárbol, no estado runtime; IDs de entidad runtime cambian, referencias externas no deben apuntar a entidades de autoría. El editor de script es un espacio separado para texto JS, abrir/descargar local y Tab de cuatro espacios; aún no vincula scripts a escena ni ejecuta JS. Los archivos de entrada/salida se limitan a 2 MiB; las operaciones de autoría serializan O(n) fuera de frame. No es un IDE completo.

## Formato v2 inspirado en PlayCanvas

`serializeScene(root,{assets,format:'entities'})` produce el mapa; `instantiateScene` acepta v1 y v2 y valida el mismo plan de nodos existente. Editor guarda v2, API sin `format` conserva v1. No se crea otro árbol ECS, gestor de referencias ni formato GPU. Los IDs de documento son estables al guardar/recargar, independientes de `World.id`, y duplicados/prefabs se desambiguan al exportar un documento conjunto. `resource_id`, parent, children, componentes por nombre, TRS directa o matrix exclusiva. Ejemplo:

```json
{"version":2,"coordinates":"LH-Y-up-Z-forward","origin":[0,0,0],"root":"room","entities":{"room":{"resource_id":"room","name":"Room","enabled":true,"parent":null,"children":["cube"],"position":[0,0,0],"rotation":[0,0,0],"scale":[1,1,1],"components":{}},"cube":{"resource_id":"cube","name":"Cube","enabled":true,"parent":"room","children":[],"position":[0,1,5],"rotation":[0,0,0],"scale":[1,1,1],"components":{"render":{"enabled":true,"mesh":"box","material":"matte"}}}}}
```

No es un archivo ejecutable directamente por PlayCanvas: coordenadas LH, rotaciones en radianes, nombres/contrato de componentes propios. Todavía no guarda settings globales, tags, assets externos, skinned meshes, animaciones, scripts, lightmaps o estado de juego. Conserva límites 10.000 entidades/64 niveles, comprueba identidad, parent/children bidireccionales, ciclos, hijos duplicados, referencias ausentes, registros no alcanzables, tipos y assets. Valida antes de tocar el mundo; rollback reutiliza implementación v1. No exportar referencias runtime o GPU.

## Verificación y límites

1. `START.bat`, abrir `http://127.0.0.1:8905/editor/` (si selecciona otro puerto, usar el anunciado). Mover paneles, seleccionar Cube, arrastrar W/E/R y escalado uniforme, probar RMB+WASD/QE/Shift, Ctrl snap y undo/redo. Seleccionar luces y cámaras y verificar iconos/frustum/conos. Probar arrastre de un hijo a otro grupo, guardar v2 y abrirlo; cargar un v1 previo. Probar Script tab y descarga. No depender de inspector para cambiar target/direction explícito durante gizmo.
2. Botón Auditar editor: `Editor native audit JSON`. Usa escena temporal y cámara controladas, comparte assets, restaura escena/cámara/herramienta, rechaza formato inválido; compara HDR con gizmo on/off, comprueba una pasada, lee píxeles de output de la pipeline con profundidad sintética 1 y 0, verifica grilla oculta y handles visibles. Registra `gridVisiblePixels>0`, `gridOccludedPixels===0`, `handlesVisibleThroughDepth>0`, `hdrChangedChannels===0`, `validationError:null`, `passed:true`. Esta auditoría **está incluida, pendiente de GPU nativa**.
3. Suite Node 706/706 y 235 controles de sintaxis (incluye 12 tests nuevos: gizmos/proyección/parent/plane/scale/rotation/picking/recursos, v2 y rechazo, reparentado e inspector/navegación). Mock de WebGPU comprueba tracking, 1 draw/1 upload, reuso de buffer, renovación del bind group al cambiar profundidad, cero draw/bytes nuevos al deshabilitar y liberación. No comprueba compilación WGSL ni equivalencia visual GPU. Chromium bloqueó acceso incluso a origen de test con routing local (`ERR_BLOCKED_BY_ADMINISTRATOR`). Prueba DOM separada sobre `about:blank`, módulos locales inline, mock Engine/GPU y **World, Transform, Input, SceneSession, Gizmos reales**: edición, duplicar, undo/redo, filtro, splitters, drag, RMB+WASD, guardar/cargar v2, capa scripts y resize correctos, sin errores JS. Evidencia y harness opcional en `validation/`; no sustituye el navegador WebGPU real. El test no mide rendimiento. Las auditorías 0.9.4 no fueron proporcionadas en este turno; última evidencia gráfica 0.9.3.
4. Gates restantes: validación nativa de esta pipeline y editor, selector de assets externo/persistencia proyecto, importación GLB y materiales, edición de scripts/componentes de gameplay, picking preciso, herramientas bake, build. El alcance de F debe retomarse con juego de integración, root motion, IK/eventos/capas y navegación según necesidad; no declarar F cerrado por el cambio de ejes. Audio/input físico, pruebas prolongadas y móviles reales siguen pendientes. No congelar API ni declarar 1.0 prematuramente.

## Hotfix de acceso 0.9.6

`/editor` redirige a `/editor/` en el servidor incluido; también se admite `/editor/index.html`. Para servidores externos, configurar redirección canónica de directorios o usar directamente `/editor/`. `npm start` usa 8080, `START.bat` usa 8906 por defecto o puerto libre si está ocupado. Consultar `validation/release-0.9.6.json`. La prueba HTTP no valida WebGPU.
