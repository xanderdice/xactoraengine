# Xactora Engine 0.9.13 — Cursor de autoría, escenas y modelos

## Interfaz y logo

- Único logo oficial del editor: `editor/xactoraengine.webp`, exactamente los 94.914 bytes aportados por el operador, sin conversión, copia adicional ni variante. Se muestra en la cabecera; el servidor lo entrega como `image/webp`. Los iconos de funciones siguen siendo SVG en CSS, no logos.
- Assets: importación con flecha horizontal que entra en un contenedor (no descarga); subir un nivel con icono carpeta/flecha arriba, fila `...` solo si hay padre y navegación por doble clic/Enter. Material con esfera esquemática. Se conserva supresión de contextmenu del navegador.
- Ayuda contiene una única entrada `Auditar editor` con icono de insecto. Abre diálogo que reúne la auditoría nativa, accesos a City/Character/Mountain/Lighting, audio/input y controles (estos últimos no son auditorías). Se mantienen los informes originales y se añaden nuevas auditorías aquí. Las demos se abren separadamente.
- Nueva escena debajo del listado. Cada fila muestra el total de actantes (raíz incluida, hijos colapsados incluidos, cursor y cámara del editor excluidos). Escena activa: conteo vivo del recorrido de jerarquía existente. Inactivas: documento guardado o snapshot de sesión. JSON ilegible: `—`, no un cero inventado. El servicio lee los documentos de escena al listar/guardar, acotados individualmente a 2 MiB; no hay polling ni coste por frame.
- Inspector sin número interno de selección. Render conserva selector de mallas registradas (primitivas y mallas ya cargadas), y agrega `Elegir modelo del proyecto…`: catálogo de GLB en subcarpetas, IDs persistentes, rutas visibles, carga explícita, selección de submalla y Aplicar. No carga todos los modelos al abrir el inspector. El catálogo descubre archivos copiados externamente sin seguir enlaces y tiene límite de 10.000 entradas. Se preserva el material de Render; para insertar la jerarquía completa usar Añadir a escena/arrastre desde Assets. GLB animado/morph/skins aún no soportados en autoría; se rechazan explícitamente. No se modifican importadores, TextureManager o shaders PBR. Cache de modelos sigue retenida por proyecto, como en versiones anteriores.

## Cursor de escena

`SceneSession` con opción `cursor:true` crea un único Actant `Cursor` bajo la raíz authored (primer hijo). Usa ECS, Transform y gizmos de traslación existentes, no un sistema paralelo. El cursor tiene marcador círculo/cruz en la misma pasada de overlay nativo, incluso con iconos de luces/cámaras desactivados. Se selecciona en jerarquía o viewport y se mueve por gizmos/inspector. Nombre bloqueado, sin cambiar padre/orden, duplicar, eliminar, desactivar, componentes, hijos, rotación o escala; son operaciones no pertinentes a un punto de colocación. No forma parte del contador de actantes jugables.

Nuevas entidades y GLB completos se posicionan en el cursor, incluso si el padre elegido tiene rotación y escala no uniforme: reutiliza inversión de base afín de gizmos. Transformación singular se rechaza. Seleccionar cursor y crear usa raíz como padre. Duplicar conserva TRS del original. El cursor comienza en [0,0,0] local de la escena; cada escena guarda su posición propia. Undo/redo, cambio de escenas, reapertura y apertura de escenas antiguas están cubiertos por los contratos del editor. Creación por código con transformación explícita prevalece sobre el cursor.

El codec v2 añade el campo opcional `editorCursor:[x,y,z]` (coordenadas locales de la raíz). El codec runtime valida el vector y lo ignora; `serializeScene` admite excluir un subárbol específico de autoría, y SceneSession excluye el cursor. No se crea cursor en el juego ni se carga otro sistema. Los JSON 0.9.12 y anteriores abren en 0.9.13 con cursor de origen; los nuevos JSON con metadata requieren codec 0.9.13 o eliminar solo `editorCursor` para abrir con una versión estricta anterior. No hay migración destructiva de proyectos. En escenas singulares no se inventa posición. La opción `cursor:false` conserva el comportamiento anterior de SceneSession.

## Verificación

737/737 Node (733 anteriores + cuatro nuevos), 249 syntax, Chromium DOM con HTTP real/GLB real/PNG real y GPU simulada sin errores de página. Prueba real de servidor confirma WebP y MIME. Revisión focalizada y grafo aproximado de imports: 249 módulos, 961 aristas, cero ausentes/ciclos/externos. Núcleo 757.135 → 757.785 B (+0,08585%), código editor 151.527 → 158.394 B (+4,53187%), imagen aparte. Ninguna nueva dependencia, módulo de producción ni shader. Sin nuevo trabajo de cursor por frame en runtime normal (Gizmos es opcional).

Benchmark CPU de build de overlay, grilla idéntica, 2.000 muestras por modo intercaladas: P50 0,099708 → 0,117705 ms (+0,017997 ms, +18,05%), P95 0,198345 → 0,214889 ms, P99 0,293846 → 0,297732 ms; 156 vértices adicionales, 4.992 B de datos de vértices, sin buffer extra ni pasada extra cuando overlay ya está activo. No son tiempos GPU ni FPS. `validation/cursor-benchmark-0.9.13.mjs` reproducible.

Auditoría nativa ampliada con lectura de píxeles del cursor visible bajo profundidad, y se conservan gates anteriores de grid/handles/HDR/texturas/liberación. Intento Chromium nativo bloqueado por `ERR_BLOCKED_BY_ADMINISTRATOR`, sin dispositivos GPU físicos. No se declara aprobada la prueba visual ni móvil. Enviar `Editor native audit JSON` desde Ayuda > Auditar editor > Auditoría WebGPU nativa. No se probaron los arrastres físicos con GPU ni Windows. Ver `validation/release-0.9.13.json` y logs.

## Siguiente

Revisar comportamiento visual con el operador, luego GLB/texture authoring (previews, modelos animados, asignación, ownership/memoria), audio externo, Play/Pause/Stop y bloque F. Sin declarar cerrados G/H ni estabilidad/móvil. Path Tracing Baker sigue pospuesto.
