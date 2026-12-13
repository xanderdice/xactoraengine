# Escenas y prefabs — API inicial 0.9.3

## Contrato

El mismo módulo sirve para guardar un subárbol de escena e instanciarlo como prefab. Es una frontera de autoría, no un segundo ECS, otro gestor de assets, una API de savegame ni un importador GLB alternativo. El motor conserva el sistema Unity LH documentado en COORDINATES.md.

```js
import { serializeScene, instantiateScene, boxGeometry } from './src/engine.js';

// engine ya inicializado con xactoraengine.create(...)
const mesh = engine.renderer.createMesh(boxGeometry());
const material = engine.renderer.createMaterial({ color: [0.8, 0.3, 0.1, 1] });
const assets = new Map([['box', mesh], ['paint', material]]);
const room = engine.createEntity('Room');
const cube = engine.createEntity('Cube');
room.addChild(cube);
cube.transform.setPosition(0, 0, 5);
cube.addComponent('render', { mesh, material });
cube.addComponent('collider', { type: 'box' });
const json = JSON.stringify(serializeScene(room, { assets }));
room.destroy();
const restored = instantiateScene(engine, JSON.parse(json), { assets });
const instance = instantiateScene(engine, JSON.parse(json), { assets });
instance.transform.setPosition(4, 0, 0);
```

La malla/material permanecen propiedad del renderer y del consumidor de assets. Cada instancia recibe entidades, transformaciones y arrays de componentes independientes, pero comparte las mismas referencias mesh/material. Cambiar un material compartido afecta a sus usuarios. El consumidor mantiene vivos los assets durante todas las instancias y los libera con sus APIs de ownership habituales; destruir un prefab no elimina esos assets. No reutilizar assets GLB/streaming si su owner va a liberarlos; usar sus rutas de importación/instanciación ya existentes para ese caso. No se guardan bytes GPU ni se adquieren nuevos assets en este módulo.

## Formato v1

Objeto JSON `{version:1, coordinates:'LH-Y-up-Z-forward', origin:[x,0,z], nodes:[...]}`. Una raíz, nodos ordenados padre antes que hijo. `parent:-1` solo en el nodo 0; demás índices referencian nodos anteriores, no los IDs de World. `name`, `enabled`, `transform` y `components` son obligatorios. Transform usa o bien `{position,rotation,scale}` o `{matrix}` (16 elementos column-major). Rotación en radianes y orden existente; FOV y ángulos de luces conservan las unidades de sus APIs existentes (grados). Componentes `{type,data}`; `data.enabled` explícito. `render.mesh` y `render.material` son claves string de un Map externo; cada clave identifica un asset y no se admiten alias de la misma identidad en ese Map. Colores y vectores son arrays numéricos. El descriptor no contiene IDs runtime, buffers, funciones o referencias circulares.

`serializeScene(root,{assets})` captura solo el subárbol de una entidad viva distinta de World.root; si se quiere guardar una escena entera, agrupar previamente el contenido compatible en una raíz de escena. `instantiateScene(engine,descriptor,{assets,parent=engine.root})` añade una raíz y devuelve esa entidad; no borra la escena existente ni selecciona automáticamente una cámara. La raíz se expresa en coordenadas locales de su padre. Los targets explícitos de cámara son posiciones de mundo (no se trasladan con el prefab). El origen del descriptor debe coincidir con el origen flotante del destino; no se aplica una transformación espacial implícita. Los límites estructurales son 10.000 nodos y 64 niveles totales desde World.root al cargar, para evitar jerarquías extremas. El consumidor debe limitar el tamaño de JSON de entrada antes de parsear si viene de red; este módulo es una API síncrona para autoría, no una frontera de seguridad de documentos arbitrarios.

## Componentes de v1

- `render`: rígido realtime con referencias externas a mesh/material válidos en el renderer de destino; color, sombras, flags LOD/impostor/oclusión, mobility. No lightmap material/chart, ni skinning, ni referencias persistentes a archivos. La selección exacta de campos vive en `src/core/scene.js`.
- `camera`: target opcional, near/far/FOV, enabled; sin selección automática de cámara.
- `light`: tipo, dirección/color/intensidad/rango/ángulos, bakeMode y opciones de sombra soportadas.
- `collider`: box, sphere, obb estáticos, dimensiones, trigger y layer/mask.

Cualquier otro componente o campo se rechaza explícitamente para no perder datos de forma silenciosa. No se serializan script instances, rigidbody, character, animaciones, joints, audio, partículas, viento, probes, clima, streams ni directBake. No incluye estado global de Engine/Renderer, savegame, registro automático de recursos, empaquetado externo de mallas/materiales/texturas, exportación GLB ni migrador entre orígenes/handedness. El formato está versionado, no congelado hasta completar G. El editor consumirá esta misma API. La carga valida estructura, tipos básicos, cámara, dimensiones de collider, modos y ownership/kind del asset mediante los sets del renderer; no pretende sustituir todas las validaciones de dominio de los subsistemas.

## Pruebas

Seis pruebas Node de roundtrip JSON, transformaciones y estado, identidad de assets y aislamiento de instancias, formato y referencias inválidos sin tocar World, rollback ante fallo inyectado, raycast real del índice Physics y rechazo de asset de otro renderer/kind y engine dispuesto. Suite completa 691/691, 226 checks. La transacción no crea recursos GPU; las entidades se crean por el mecanismo existente y los batches se reconstruyen de manera normal en el siguiente render. El rollback elimina entidades/componentes creados, no rebobina IDs/revisiones monotónicos de World.

Run All de 0.9.3 incluye `Scene roundtrip GPU audit JSON` dentro de la auditoría de materiales: render del subárbol original, destrucción, reconstrucción desde JSON, comparación HDR exacta, collider, transformación, aislamiento, no nuevas mallas/materiales y liberación de entidades. Se reutiliza el fixture nativo existente. GPU nativa 0.9.3 pendiente. No afirmar reducción de memoria total ni mejoras FPS a partir de estas pruebas; no hay cambios de hot path, shaders ni pipelines. El gate de diez minutos, móviles, Web Audio nativo e input de hardware siguen pendientes.

Actualización: validación nativa 0.9.3 aprobada (tres escenas, HDR exacto y todos los flags del roundtrip correctos). El editor 0.9.4 consume este mismo contrato; ver EDITOR_094.md.

## Extensión 0.9.5

El formato v1 se conserva para consumidores existentes. `serializeScene(root,{assets,format:'entities'})` genera v2 con mapa `entities` inspirado en PlayCanvas y relaciones por ID. `instantiateScene` acepta ambos y utiliza un único plan validado. El editor guarda v2. `sceneComponentSchemas`, `sceneComponentOptions`, `validateSceneComponent` exponen metadata y validación de autoría al inspector. Ver `EDITOR_095.md` para ejemplo y restricciones. No confundir v2 con JSON directamente compatible con PlayCanvas.

## Contrato vigente: tags, NPC y Scene Manager

Los nodos v1/v2 pueden incluir `tags: ["enemy", "patrol"]`; lista omitida cuando vacía, máximo 128 etiquetas únicas de hasta 128 caracteres, sin comas, controles ni espacios extremos. Se valida antes de instanciar; las copias no comparten el Set. `npc` es un componente habilitable sin parámetros propios. `engine.scenes` reutiliza este codec para cargar, reemplazar y descargar raíces gestionadas; `loadURL` limita la lectura a 8 MiB y admite cancelación. La aplicación resuelve y conserva los assets; no se interpreta JS authored. Véase [contrato de proyectos y runtime](EDITOR_0962.md). Los proyectos nuevos usan `<nombre>.xac` JSON, los antiguos `project.json` hasta conversión explícita.
