# Xactora Engine 0.10.4 — Manual de programación

Manual para integrar el motor desde cero, sin el editor. Referencia de la implementación distribuida con esta versión. JavaScript ES Modules y WGSL nativos. La API pública se distingue de las clases internas; que un módulo exporte una clase no significa que sea una interfaz estable para aplicaciones. Los enlaces a líneas corresponden al código de esta versión.

## 1. Instalación y primera escena

Necesitás un navegador con WebGPU, un contexto seguro (HTTPS o localhost) y un servidor HTTP que sirva módulos JavaScript. Node 20+ es necesario sólo para las herramientas de desarrollo y servidor local. Ejecutá `START.bat` o `npm start` en la raíz; no se necesita instalar paquetes. No abras la página mediante `file://`. El juego exportado puede alojarse como un sitio estático; conservar `src/`, `vendor/`, `game.json`, `scenes/`, `assets/` y los módulos de scripts que haya generado el exportador. Los archivos de `src/` no necesitan el editor.

HTML básico al lado del paquete exportado:

```html
<!doctype html>
<html lang="es">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{margin:0}canvas{display:block;width:100vw;height:100vh}</style>
<canvas id="game" tabindex="0"></canvas>
<button id="start">Jugar</button>
<script type="module">
import {openProjectGame} from './src/assets/project-game.js';
const game = await openProjectGame(document.querySelector('#game'),
    new URL('./game.json', import.meta.url), {allowProjectScripts:true});
const start = document.querySelector('#start');
start.onclick = async () => { await game.play(); };
window.addEventListener('pagehide', () => { void game.dispose(); }, {once:true});
</script>
</html>
```

Sólo autorizar scripts de proyectos de confianza. Para audio, desbloquear `game.engine.audio.unlock()` desde un gesto del usuario cuando corresponda. El exportador aporta el manifiesto, módulos de scripts y las dependencias declaradas. Consultar [receta procedural](../lab/procedural-source.js).

## 2. Modelo de ejecución

Cada instancia tiene un Clock de simulación en Worker, con paso fijo y presentación independiente por `requestAnimationFrame` en Main. No hay modo editor ni simulación local alternativa. Main recibe estados visuales, administra WebGPU, input y recursos. El Worker calcula lógica, físicas, animación y cámaras habilitadas. En un dispositivo de 60 Hz la cadencia habitual de rAF es 60 Hz, pero no constituye un máximo universal. La GPU puede renderizar un estado completado mientras la lógica prepara el siguiente; se omiten presentaciones obsoletas y la cola se mantiene acotada. Si la CPU no puede sostener el paso fijo, no se promete tiempo real indefinidamente.

`systems` configura booleanos independientes (`scripts`, `physics`, `animation`, `camera`, `audio`). Por defecto activos. Un `source` personalizado exige scripts deshabilitados; el editor sólo autoriza scripts al exportar o ejecutar el juego separado. Cada pestaña posee una instancia y sus propios recursos.

## 3. API recomendada: `openProjectGame`

- `openProjectGame(canvas, manifestURL, {createEngine, allowProjectScripts=false, systems, source=null, onError=console.error})` devuelve una promesa con la sesión. `createEngine` es una función opcional de construcción; no sustituir la arquitectura de simulación. `source` es un proveedor de documentos y assets, no una segunda escena lógica. Si se usa `source`, `manifestURL` puede ser `null`.
- `game.engine`: motor, acceso a recursos y diagnósticos. No modificar el World gráfico para implementar lógica.
- `game.manifest`: configuración del paquete validado. `game.running`: estado de ejecución.
- `await game.play()`, `await game.pause()`, `await game.step()`: ejecutar, pausar y avanzar un paso fijo desde pausa. `await game.load(name)`: cambiar a una escena incluida. No invocar transiciones simultáneamente.
- `game.presentation()`: informe de cámara, envíos, estado de render y pipeline. `await game.waitForPresentation({after})`: espera un envío posterior al contador indicado; no garantiza FPS físicos.
- `game.inspectorTargets`: GUID y nombre de los Actantes inspeccionables. `await game.inspectActant(guid)`: estado confirmado por Worker. `await game.editActant(guid, patch)`, `await game.editActants([{guid,patch}])`: editar TRS/habilitado de objetivos admitidos mientras la sesión está pausada. No admiten cualquier cambio estructural ni componentes arbitrarios. Validación de lote antes de aplicar.
- `game.playAudio(actant)`: reproduce un clip de objetivo de audio de una sesión activa. `game.imageURL(id,signal)`: resuelve una imagen HUD; llamar a `release()` del resultado cuando deje de usarse.
- `await game.dispose()`: esperar liberación de sesión y recursos. No reutilizar el objeto cerrado.

```js
await game.pause();
const target = game.inspectorTargets.find(a => a.name === 'Cube');
if (target) {
    const before = game.presentation().submitted;
    await game.editActant(target.guid, {position:[0, 1, 3]});
    await game.waitForPresentation({after:before});
}
await game.play();
```

### Escena procedural

El ejemplo `../lab/procedural-source.js` define `proceduralSource()` con entidades v2, identidad y orden de hijos, cámara y luz. Puede usarse directamente:

```js
import {openProjectGame} from './src/assets/project-game.js';
import {proceduralSource} from './lab/procedural-source.js';
const game = await openProjectGame(canvas, null, {
    source: proceduralSource(),
    systems: {scripts:false,physics:false,audio:false}
});
await game.play();
```

Un documento v2 contiene `version:2`, `coordinates:'LH-Y-up-Z-forward'`, `origin`, `root`, `entities` y `settings`. Cada registro incluye `resource_id`, `name`, `enabled`, `parent`, `children`, `position`, `rotation`, `scale`, `components` y opcionalmente `tags` o `model`. `root` es el GUID de la entidad raíz. Las referencias deben ser válidas y los padres/hijos consistentes. No reutilizar GUID de objetos de runtime destruidos. Coordenadas: +X derecha, +Y arriba, +Z adelante; ángulos TRS en radianes. Unidades de escena coherentes, habitualmente metros. Los handles incorporados del cargador son `box`, `sphere` y `matte`.

## 4. Scripts, Actantes y física

En el editor crear un asset `.js` y asignarlo al componente Script de un Actante. El cargador del paquete resuelve los módulos autorizados; usar el import map `xactora` del juego exportado. Ejemplo:

```js
import {Script} from 'xactora';
export default class Spin extends Script {
    onInitialize() { this.speed = this.attributes.speed ?? 1; }
    onUpdate() { this.actant.transform.rotateAt(0, this.speed, 0); }
}
```

`moveAt`, `rotateAt` y `scaleAt` reciben tasas por segundo e integran el delta internamente; no multiplicar por `this.dt` dos veces.

`onInitialize`, `onEnable`, `onUpdate`, `onDisable`, `onDestroy`: callbacks del ciclo de vida; `onUpdate()` no recibe dt posicional. `this.dt` es el delta de la llamada, `this.actant` la entidad, `this.engine` la API lógica del Worker y `this.attributes` los atributos declarados por binding. No acceden directamente al DOM ni a WebGPU. `Actant` tiene identidad, nombre, padre, hijos, `Transform`, tags y mapa de componentes; usar sus métodos para respetar revisiones y lifecycle. `active` incluye estado de ancestros; `enabled` sólo estado propio. Para cuerpos dinámicos y personajes usar comandos del sistema físico en vez de imponer TRS de simulación. Ver `Physics` y `Transform` en el índice.

## 5. Recursos y render

La API de bajo nivel `Engine` (alias `xactoraengine`) se importa de `engine.js`. `await Engine.create(canvas, options)` inicializa WebGPU; `await engine.openScene(scene,{assets,systems,...})` abre la autoridad; `await engine.start()` la ejecuta, `await engine.pause()` la pausa, `await engine.closeScene()` cierra escena y `await engine.dispose()` libera todo. Preferir `openProjectGame` para resolver assets automáticamente. `engine.loadGLB(input,options)` prepara modelo inactivo desde URL/Blob/bytes y usa lectura parcial si corresponde. No insertar el modelo directamente en el World gráfico como gameplay. El manifiesto registra rutas/identidades y el cargador gestiona residencia, compresión y retiro. `.mat` es autoridad de materiales. `sceneSettings()` valida la configuración de escena y `sceneComponentSchemas` los componentes. Las propiedades GPU y clases internas se consultan en el índice, no se mutan a ciegas.

`engine.setFPS(fps)` controla presentación (`0` sin límite propio); `engine.setQuality(profile)` configura los presupuestos (`auto`, `performance`, `balanced`, `realistic`, `manual`). `engine.memoryReport()` distingue categorías de memoria; `gpuTrackedBytes` no equivale a VRAM física del proceso; el heap informado por navegador no es RAM total. No sumar categorías superpuestas. No modificar texturas fuente para reducir artificialmente memoria. La configuración de proyecto define frecuencias, perfil, escalas y HUD. Ver [rendimiento](../docs/PERFORMANCE.md) y [assets](../docs/ASSETS.md).

## 6. Campos declarativos

Las tablas siguientes se derivan de los esquemas del código vigente. Los valores de vectores son lineales para colores y de tamaño indicado. No todos los campos opcionales tienen un default explícito en el esquema del componente; el subsistema que consume el campo define el comportamiento cuando está ausente. `enabled` debe estar presente en componentes serializados. Los validadores tienen invariantes entre campos (por ejemplo, rango de exposición, física y referencias); los valores de tabla no las sustituyen.
### Componentes

#### npc

| Campo | Tipo / longitud | Opciones declaradas |
|---|---|---|

#### camera

| Campo | Tipo / longitud | Opciones declaradas |
|---|---|---|
| followPlayer | "boolean" | — |
| followOffset | 3 | — |
| target | 3 | — |
| near | "number" | — |
| far | "number" | — |
| fov | "number" | — |

#### cameraController

| Campo | Tipo / longitud | Opciones declaradas |
|---|---|---|
| mode | "string" | ["fixed","freeFly","wasdFly","thirdPerson","firstPerson","orbit","topDown","lookAt"] |
| target | "actant" | — |
| speed | "number" | — |
| sensitivity | "number" | — |
| distance | "number" | — |
| height | "number" | — |
| lookHeight | "number" | — |
| collision | "boolean" | — |
| collisionRadius | "number" | — |

#### light

| Campo | Tipo / longitud | Opciones declaradas |
|---|---|---|
| type | "string" | ["directional","point","spot"] |
| color | 3 | — |
| direction | 3 | — |
| intensity | "number" | — |
| range | "number" | — |
| innerAngle | "number" | — |
| outerAngle | "number" | — |
| bakeMode | "string" | ["auto","static","mixed","dynamic"] |
| castShadows | "boolean" | — |
| shadowCascades | "number" | — |
| shadowDistance | "number" | — |
| shadowCasterDistance | "number" | — |
| shadowSplitLambda | "number" | — |
| shadowBias | "number" | — |
| shadowNormalBias | "number" | — |
| shadowSoftness | "number" | — |
| shadowStrength | "number" | — |
| shadowNear | "number" | — |
| volumetric | "boolean" | — |
| volumetricIntensity | "number" | — |
| shadowFilter | "string" | ["pcf","pcss"] |
| shadowAngularRadius | "number" | — |
| shadowMaxPenumbra | "number" | — |

#### render

| Campo | Tipo / longitud | Opciones declaradas |
|---|---|---|
| mesh | "asset" | — |
| material | "asset" | — |
| color | 4 | — |
| castShadows | "boolean" | — |
| receiveShadows | "boolean" | — |
| lod | "boolean" | — |
| impostor | "boolean" | — |
| occluder | "boolean" | — |
| occlusionCull | "boolean" | — |
| mobility | "string" | ["static","dynamic"] |

#### collider

| Campo | Tipo / longitud | Opciones declaradas |
|---|---|---|
| type | "string" | ["box","sphere","obb"] |
| radius | "number" | — |
| halfExtents | 3 | — |
| trigger | "boolean" | — |
| layer | "number" | — |
| mask | "number" | — |

#### rigidbody

| Campo | Tipo / longitud | Opciones declaradas |
|---|---|---|
| type | "string" | ["static","dynamic"] |
| mass | "number" | — |
| gravityScale | "number" | — |
| restitution | "number" | — |
| friction | "number" | — |
| allowSleep | "boolean" | — |
| angular | "boolean" | — |
| angularDamping | "number" | — |

#### character

| Campo | Tipo / longitud | Opciones declaradas |
|---|---|---|
| playerInput | "boolean" | — |
| cameraRelative | "boolean" | — |
| radius | "number" | — |
| height | "number" | — |
| skin | "number" | — |
| stepHeight | "number" | — |
| slopeLimit | "number" | — |
| groundSnap | "number" | — |
| gravityScale | "number" | — |
| speed | "number" | — |
| jumpSpeed | "number" | — |
| layer | "number" | — |
| mask | "number" | — |

#### script

| Campo | Tipo / longitud | Opciones declaradas |
|---|---|---|
| asset | "string" | — |
| bindings | "scriptBindings" | — |

#### audioListener

| Campo | Tipo / longitud | Opciones declaradas |
|---|---|---|
| target | 3 | — |

#### audioSource

| Campo | Tipo / longitud | Opciones declaradas |
|---|---|---|
| clip | "string" | — |
| bus | "string" | ["master","music","sfx","voice"] |
| volume | "number" | — |
| loop | "boolean" | — |
| spatial | "boolean" | — |
| refDistance | "number" | — |
| maxDistance | "number" | — |
| rolloff | "number" | — |

### Configuración de escena

| Campo | Valor inicial | Opciones/rango | Tipo especial |
|---|---|---|---|
| environment.background.type | "solid" | ["solid","procedural","hdr","video"] | — |
| environment.background.color | [0.035,0.055,0.09,1] | [0,64] | linearColor |
| environment.background.asset | "" | "environmentHDR" | — |
| environment.background.intensity | 1 | [0,64] | — |
| environment.background.videoLoop | true | — | — |
| environment.background.videoFrameRate | 0 | [0,60] | Entero |
| environment.lighting.mode | "ambient" | ["none","ambient","ibl"] | — |
| environment.lighting.source | "background" | ["background","asset","procedural"] | — |
| environment.lighting.asset | "" | "environmentHDR" | — |
| environment.lighting.videoUpdateHz | 0 | [0,60] | Entero |
| environment.lighting.color | [0.12,0.14,0.19] | [0,64] | linearColor |
| environment.lighting.intensity | 1 | [0,64] | — |
| environment.lighting.qualityPreset | "global" | ["performance","balanced","realistic","auto","manual","global"] | — |
| environment.lighting.cubeSize | 64 | [32,64,128] | — |
| environment.fog.enabled | false | — | — |
| environment.fog.mode | "global" | ["global","distance","dense"] | — |
| environment.fog.color | [0.38,0.46,0.53] | [0,64] | linearColor |
| environment.fog.density | 0.004 | [0,10] | — |
| environment.fog.start | 0.65 | [0,0.98] | — |
| environment.fog.end | 0.97 | [0.001,1] | — |
| environment.fog.intensity | 1 | [0,1] | — |
| environment.weather.enabled | false | — | — |
| environment.weather.preset | "clear" | ["clear","clouds","wet","puddles","overcast","rain","snow","mist"] | — |
| environment.weather.qualityPreset | "global" | ["performance","balanced","realistic","auto","manual","global"] | — |
| environment.weather.rainCount | 2400 | [0,8192] | Entero |
| environment.weather.snowCount | 1200 | [0,8192] | Entero |
| environment.weather.cloudOctaves | 2 | [1,3] | Entero |
| environment.wind.enabled | false | — | — |
| environment.wind.velocity | [0,0,0] | [-100,100] | — |
| environment.wind.gust | 0 | [0,1] | — |
| environment.wind.period | 8 | [0.1,3600] | — |
| environment.wind.turbulence | 0 | [0,100] | — |
| environment.wind.wavelength | 32 | [0.1,1000000] | — |
| physics.gravity | [0,-9.81,0] | [-1000000,1000000] | — |
| rendering.tonemap | "neutral" | ["none","neutral","aces","reinhard","agx"] | — |
| rendering.exposure | 1 | [0.001,100] | — |
| rendering.ambientOcclusion | false | — | — |
| rendering.ambientOcclusionMode | "horizon" | ["horizon","ssao"] | — |
| rendering.ambientOcclusionPreset | "global" | ["performance","balanced","realistic","auto","manual","global"] | — |
| rendering.ambientOcclusionQuality | "low" | ["low","medium","high"] | — |
| rendering.ambientOcclusionRadius | 0.8 | [0.01,10] | — |
| rendering.ambientOcclusionStrength | 0.5 | [0,4] | — |
| rendering.bloom | false | — | — |
| rendering.bloomPreset | "global" | ["performance","balanced","realistic","auto","manual","global"] | — |
| rendering.bloomQuality | "low" | ["low","high"] | — |
| rendering.bloomIntensity | 0.1 | [0,4] | — |
| rendering.bloomThreshold | 1 | [0,64] | — |
| rendering.bloomRadius | 1 | [0.01,10] | — |
| rendering.bloomMode | "physical" | ["classic","physical"] | — |
| rendering.streak.enabled | false | — | — |
| rendering.streak.preset | "global" | ["performance","balanced","realistic","auto","manual","global"] | — |
| rendering.streak.quality | "low" | ["low","high"] | — |
| rendering.streak.length | 4 | [1,5] | Entero |
| rendering.streak.threshold | 1.5 | [0.01,100] | — |
| rendering.streak.intensity | 0.1 | [0,2] | — |
| rendering.flare.enabled | false | — | — |
| rendering.flare.preset | "global" | ["performance","balanced","realistic","auto","manual","global"] | — |
| rendering.flare.hdr | true | — | — |
| rendering.flare.intensity | 0.45 | [0,5] | — |
| rendering.vignette.enabled | false | — | — |
| rendering.vignette.preset | "global" | ["performance","balanced","realistic","auto","manual","global"] | — |
| rendering.vignette.intensity | 0.12 | [0,1] | — |
| rendering.autoExposure.enabled | false | — | — |
| rendering.autoExposure.preset | "global" | ["performance","balanced","realistic","auto","manual","global"] | — |
| rendering.autoExposure.key | 0.18 | [0.02,0.8] | — |
| rendering.autoExposure.min | 0.5 | [0.01,32] | — |
| rendering.autoExposure.max | 2 | [0.01,64] | — |
| rendering.autoExposure.speedUp | 1.2 | [0.05,20] | — |
| rendering.autoExposure.speedDown | 2.5 | [0.05,20] | — |
| rendering.autoExposure.compensation | 0 | [-4,4] | — |
| rendering.grading.enabled | false | — | — |
| rendering.grading.preset | "global" | ["performance","balanced","realistic","auto","manual","global"] | — |
| rendering.grading.contrast | 1 | [0.5,2] | — |
| rendering.grading.saturation | 1 | [0,2] | — |
| rendering.grading.intensity | 1 | [0,1] | — |
| rendering.lut.enabled | false | — | — |
| rendering.lut.preset | "global" | ["performance","balanced","realistic","auto","manual","global"] | — |
| rendering.lut.look | "natural" | ["natural","cinematic","warm","cool","tealOrange","vintage","noir"] | — |
| rendering.lut.intensity | 0.65 | [0,1] | — |
| rendering.lut.resolution | 17 | [17,33] | — |
| rendering.aa.enabled | false | — | — |
| rendering.aa.mode | "spatial" | ["spatial","temporal"] | — |
| rendering.aa.preset | "global" | ["performance","balanced","realistic","auto","manual","global"] | — |
| rendering.aa.quality | "low" | ["low","high"] | — |
| rendering.aa.intensity | 0.8 | [0,1] | — |
| rendering.sharpen.enabled | false | — | — |
| rendering.sharpen.preset | "global" | ["performance","balanced","realistic","auto","manual","global"] | — |
| rendering.sharpen.intensity | 0.25 | [0,1] | — |
| shadows.enabled | true | — | — |
| shadows.qualityPreset | "global" | ["performance","balanced","realistic","auto","manual","global"] | — |
| shadows.resolution | 1024 | [128,256,512,1024,2048,4096] | — |
| shadows.maxCascades | 2 | [1,3] | Entero |
| shadows.maxViews | 6 | [1,8] | Entero |
| shadows.filter | "light" | ["light","pcf","pcss"] | — |
| shadows.cache | true | — | — |
| shadows.coarseCulling | true | — | — |
| globalIllumination.enabled | false | — | — |
| globalIllumination.qualityPreset | "global" | ["performance","balanced","realistic","auto","manual","global"] | — |
| globalIllumination.samples | 8 | [4,16] | Entero |
| globalIllumination.resolutionDivisor | 4 | [2,4] | — |
| globalIllumination.radius | 1.5 | [0.05,10] | — |
| globalIllumination.intensity | 1 | [0,4] | — |
| globalIllumination.debug | false | — | — |
| volumetricLighting.enabled | false | — | — |
| volumetricLighting.qualityPreset | "global" | ["performance","balanced","realistic","auto","manual","global"] | — |
| volumetricLighting.steps | 16 | [4,32] | Entero |
| volumetricLighting.resolutionDivisor | 4 | [2,4] | — |
| volumetricLighting.maxLocalLights | 2 | [0,4] | Entero |
| volumetricLighting.density | 0.02 | [0,2] | — |
| volumetricLighting.intensity | 1 | [0,16] | — |
| volumetricLighting.anisotropy | 0.6 | [-0.9,0.9] | — |
| volumetricLighting.maxDistance | 100 | [0.1,1000] | — |
| lightmapping.bakingLights | "autobake" | ["off","autobake"] | — |

### Configuración del paquete

| Campo | Valor inicial | Opciones/rango | Tipo especial |
|---|---|---|---|
| runtime.fps | 60 | [0,null] | — |
| runtime.physicsHz | 60 | [15,120] | Entero |
| runtime.scriptHz | 60 | [15,120] | Entero |
| quality.quality | "auto" | ["performance","balanced","realistic","auto","manual"] | — |
| quality.resolution | null | — | — |
| quality.resolutionScale | 1 | [0.25,1] | — |
| quality.minResolutionScale | 0.55 | [0.25,1] | — |
| quality.adaptiveQuality | true | — | — |
| quality.adaptResolution | true | — | — |
| quality.adaptShadows | true | — | — |
| quality.adaptLOD | true | — | — |
| quality.adaptPost | true | — | — |

### Materiales `.mat`

| Campo | Tipo | Valor sugerido | Límite / opciones | Obligatorio |
|---|---|---|---|---|
| baseColor | 4 | [1,1,1,1] | 1 | Sí |
| roughness | "number" | 0.65 | 1 | Sí |
| metallic | "number" | 0 | 1 | Sí |
| workflow | "string" | "metallicRoughness" | ["metallicRoughness","specularGlossiness"] | No |
| specularFactor | "number" | 1 | 1 | No |
| specularColor | 3 | [1,1,1] | 65504 | No |
| normalScale | "number" | 1 | 65504 | No |
| aoStrength | "number" | 1 | 1 | No |
| emissiveColor | 3 | [0,0,0] | 65504 | No |
| unlit | "boolean" | false | — | No |
| alphaMode | "string" | "opaque" | ["opaque","mask","blend"] | No |
| alphaCutoff | "number" | 0.5 | 1 | No |

Mapas: `texture` (Color base), `normalMap` (Normal), `ormMap` (ORM (R: AO, G: roughness, B: metallic)), `aoMap` (Oclusión ambiental), `emissiveMap` (Emisión), `specularMap` (Specular (A)), `specularColorMap` (Specular RGB / Glossiness A).


## 7. Índice de clases por módulo

Inventario estático de las 59 declaraciones/expresiones de clase encontradas. Las tablas incluyen firmas y asignaciones directas a `this` (incluidas las internas), con enlace a la implementación. No implican permisos de escritura ni documentan exhaustivamente campos dinámicos creados por otros módulos. Para el contrato de argumentos, retornos y efectos de clases internas, consultar la implementación enlazada. Los miembros auxiliares no constituyen API pública.

## animation/animator.js

Muestreo, controladores, poses, huesos y morphs; ejecución por el sistema de animación.

### AnimationSystem

Evalúa animaciones y poses, con políticas de frecuencia/LOD.

- Fuente: [animation/animator.js:10](animation/animator.js#L10). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `world` | `world` | [L11](animation/animator.js#L11) |
| `states` | `new WeakMap()` | [L11](animation/animator.js#L11) |
| `stats` | `empty()` | [L11](animation/animator.js#L11) |
| `preset` | `'balanced'` | [L11](animation/animator.js#L11) |
| `nearDistance` | `15` | [L11](animation/animator.js#L11) |
| `farDistance` | `45` | [L11](animation/animator.js#L11) |
| `skeletalLODEnabled` | `true` | [L11](animation/animator.js#L11) |
| `cpuCullingEnabled` | `true` | [L11](animation/animator.js#L11) |
| `frameId` | `0` | [L11](animation/animator.js#L11) |
| `frame` | `null` | [L11](animation/animator.js#L11) |
| `controllers` | `new Map()` | [L11](animation/animator.js#L11) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(world)` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L11](animation/animator.js#L11) |
| `addController(root, controller)` | Añade controller. | [L12](animation/animator.js#L12) |
| `removeController(root, controller)` | Elimina controller. | [L13](animation/animator.js#L13) |
| `fullPose(s)` | Consultar implementación y consumidores; miembro full pose. | [L14](animation/animator.js#L14) |
| `getRenderPose(actant)` | Consulta render pose. | [L15](animation/animator.js#L15) |
| `getPose(actant)` | Consulta pose. | [L16](animation/animator.js#L16) |
| `getPlaybackTime(actant)` | Read the unquantized clock, including a transport command not sampled yet. | [L18](animation/animator.js#L18) |
| `getSampleTime(actant)` | Consulta sample time. | [L23](animation/animator.js#L23) |
| `getBlendSample(actant)` | Consulta blend sample. | [L24](animation/animator.js#L24) |
| `isDeferred(actant)` | Comprueba deferred. | [L25](animation/animator.js#L25) |
| `resolvePending(s, c)` | Resuelve pending. | [L26](animation/animator.js#L26) |
| `evaluate(s, c, plan, time, poseTime, key, frame)` | Consultar implementación y consumidores; miembro evaluate. | [L27](animation/animator.js#L27) |
| `update(dt, camera=null, {deferRenderPoses=false,simulationHz=0}={})` | Actualiza el objeto. | [L32](animation/animator.js#L32) |
| `addAsset(frame, asset)` | Añade asset. | [L49](animation/animator.js#L49) |
| `prepareSample(s, c, resolvePose=false)` | A consumer requesting the actual pose need not allocate another deferred record. | [L51](animation/animator.js#L51) |
| `sampleState(s, c, frame, alreadyDeferred=false, resolvePose=false)` | Muestrea state. | [L60](animation/animator.js#L60) |


## animation/blend-tree.js

Muestreo, controladores, poses, huesos y morphs; ejecución por el sistema de animación.

### BlendTreeController

Clase del módulo blend-tree.js; Muestreo, controladores, poses, huesos y morphs; ejecución por el sistema de animación.

- Fuente: [animation/blend-tree.js:12](animation/blend-tree.js#L12). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `tree` | `tree` | [L15](animation/blend-tree.js#L15) |
| `durations` | `tree.points.map(p=>{const d=duration(p);if(!finite(d)\|\|d<=0)throw Error('Blend tree requires positive clip duration');return d;})` | [L15](animation/blend-tree.js#L15) |
| `apply` | `apply` | [L15](animation/blend-tree.js#L15) |
| `phase` | `((phase%1)+1)%1` | [L15](animation/blend-tree.js#L15) |
| `speed` | `speed` | [L15](animation/blend-tree.js#L15) |
| `playing` | `true` | [L15](animation/blend-tree.js#L15) |
| `values` | `[0,0]` | [L15](animation/blend-tree.js#L15) |
| `value` | `tree.points[0].value` | [L15](animation/blend-tree.js#L15) |
| `selection` | `blendSpaceWeights(this.tree,...this.values)` (actualización) | [L23](animation/blend-tree.js#L23) |
| `selectionDuration` | `this.selection.reduce((n,q)=>n+q.weight*this.durations[p.indexOf(q.point)],0)` (actualización) | [L23](animation/blend-tree.js#L23) |
| `sample` | `{}` (actualización) | [L30](animation/blend-tree.js#L30) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(tree, {duration,apply,value,phase=0,speed=1}={})` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L13](animation/blend-tree.js#L13) |
| `set(name, value)` | Establece el objeto. | [L17](animation/blend-tree.js#L17) |
| `get(name)` | Consulta el objeto. | [L18](animation/blend-tree.js#L18) |
| `update(dt)` | Actualiza el objeto. | [L19](animation/blend-tree.js#L19) |
| `report()` | Devuelve informe de el objeto. | [L34](animation/blend-tree.js#L34) |


## animation/morph.js

Muestreo, controladores, poses, huesos y morphs; ejecución por el sistema de animación.

### MorphState

Clase del módulo morph.js; Muestreo, controladores, poses, huesos y morphs; ejecución por el sistema de animación.

- Fuente: [animation/morph.js:6](animation/morph.js#L6). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `defaults` | `morphWeights(defaults,defaults.length)` | [L7](animation/morph.js#L7) |
| `names` | `Object.freeze([...names])` | [L7](animation/morph.js#L7) |
| `tracks` | `tracks` | [L7](animation/morph.js#L7) |
| `output` | `this.defaults.slice()` | [L7](animation/morph.js#L7) |
| `manual` | `null` | [L7](animation/morph.js#L7) |
| `lastClip` | `undefined` | [L7](animation/morph.js#L7) |
| `lastTime` | `NaN` | [L7](animation/morph.js#L7) |
| `lastNestedKey` | `null` (actualización) | [L9](animation/morph.js#L9) |
| `external` | `true` (actualización) | [L11](animation/morph.js#L11) |
| `externalFrame` | `-1` (actualización) | [L11](animation/morph.js#L11) |
| `externalSample` | `0` (actualización) | [L11](animation/morph.js#L11) |
| `nestedScratch` | `[]` (actualización) | [L18](animation/morph.js#L18) |
| `blendScratch` | `this.defaults.slice()` (actualización) | [L19](animation/morph.js#L19) |
| `lastFrom` | `from` (actualización) | [L19](animation/morph.js#L19) |
| `lastFromTime` | `fromTime` (actualización) | [L19](animation/morph.js#L19) |
| `lastWeight` | `weight` (actualización) | [L19](animation/morph.js#L19) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(defaults, names, tracks=new Map())` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L7](animation/morph.js#L7) |
| `setWeights(values)` | Establece weights. | [L8](animation/morph.js#L8) |
| `reset()` | Reinicia el objeto. | [L9](animation/morph.js#L9) |
| `bindExternal()` | The projection consumes sampled weights, never evaluates the clip locally. | [L11](animation/morph.js#L11) |
| `validateExternalWeights(weights, frame, sample=0)` | Valida external weights. | [L12](animation/morph.js#L12) |
| `publishExternalWeights(weights, frame, sample=0)` | Consultar implementación y consumidores; miembro publish external weights. | [L17](animation/morph.js#L17) |
| `sampleNested(clip, time, blend, out, depth)` | Muestrea nested. | [L18](animation/morph.js#L18) |
| `sample(clip, time, blend=null)` | Muestrea el objeto. | [L19](animation/morph.js#L19) |


## animation/state-machine.js

Muestreo, controladores, poses, huesos y morphs; ejecución por el sistema de animación.

### AnimationController

Clase del módulo state-machine.js; Muestreo, controladores, poses, huesos y morphs; ejecución por el sistema de animación.

- Fuente: [animation/state-machine.js:24](animation/state-machine.js#L24). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `data` | `data` | [L26](animation/state-machine.js#L26) |
| `play` | `play` | [L26](animation/state-machine.js#L26) |
| `durations` | `new Map()` | [L26](animation/state-machine.js#L26) |
| `values` | `data.defaults.slice()` | [L26](animation/state-machine.js#L26) |
| `tick` | `tick` | [L26](animation/state-machine.js#L26) |
| `progress` | `progress` | [L26](animation/state-machine.js#L26) |
| `graph` | `graph` | [L26](animation/state-machine.js#L26) |
| `state` | `graph.initial` | [L26](animation/state-machine.js#L26) |
| `elapsed` | `0` | [L26](animation/state-machine.js#L26) |
| `fadeRemaining` | `0` | [L26](animation/state-machine.js#L26) |
| `transitions` | `0` | [L26](animation/state-machine.js#L26) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(graph, {play,duration,tick=null,progress=null})` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L26](animation/state-machine.js#L26) |
| `set(name, value)` | Establece el objeto. | [L27](animation/state-machine.js#L27) |
| `get(name)` | Consulta el objeto. | [L28](animation/state-machine.js#L28) |
| `trigger(name)` | Consultar implementación y consumidores; miembro trigger. | [L29](animation/state-machine.js#L29) |
| `resetTrigger(name)` | Reinicia trigger. | [L30](animation/state-machine.js#L30) |
| `setTrigger(name, value)` | Establece trigger. | [L31](animation/state-machine.js#L31) |
| `update(dt)` | parameters/triggers until it finishes: never jump from a partially mixed pose. | [L34](animation/state-machine.js#L34) |
| `report()` | Devuelve informe de el objeto. | [L41](animation/state-machine.js#L41) |


## assets/lod-jobs.js

Carga, validación, recetas, transferencia y propiedad de assets. No retener los buffers recuperables.

### LODJobs

Clase del módulo lod-jobs.js; Carga, validación, recetas, transferencia y propiedad de assets. No retener los buffers recuperables.

- Fuente: [assets/lod-jobs.js:1](assets/lod-jobs.js#L1). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `pending` | `new Map()` | [L2](assets/lod-jobs.js#L2) |
| `next` | `0` | [L2](assets/lod-jobs.js#L2) |
| `worker` | `null` | [L2](assets/lod-jobs.js#L2) |
| `terminalError` | `error` (actualización) | [L12](assets/lod-jobs.js#L12) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor()` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L2](assets/lod-jobs.js#L2) |
| `get active()` | Consultar implementación y consumidores; miembro active. | [L3](assets/lod-jobs.js#L3) |
| `submit(message, transfer)` | Consultar implementación y consumidores; miembro submit. | [L4](assets/lod-jobs.js#L4) |
| `generate(geometry, options={}, consumeGeometry=false)` | Consultar implementación y consumidores; miembro generate. | [L9](assets/lod-jobs.js#L9) |
| `generateSkin(geometry, joints, weights, morph, options={})` | Consultar implementación y consumidores; miembro generate skin. | [L10](assets/lod-jobs.js#L10) |
| `close(error=Error('LOD worker cerrado'), terminal=false)` | Cierra el objeto. | [L11](assets/lod-jobs.js#L11) |


## assets/project-resources.js

Carga, validación, recetas, transferencia y propiedad de assets. No retener los buffers recuperables.

### ProjectResources

Resuelve identificadores de assets y mantiene el conjunto residente, reutilizando recursos entre cargas.

- Fuente: [assets/project-resources.js:32](assets/project-resources.js#L32). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `textureCache` | `textureCache` | [L33](assets/project-resources.js#L33) |
| `engine` | `engine` | [L33](assets/project-resources.js#L33) |
| `assets` | `new Map(builtins)` | [L33](assets/project-resources.js#L33) |
| `read` | `read` | [L33](assets/project-resources.js#L33) |
| `modelLinks` | `modelLinks` | [L33](assets/project-resources.js#L33) |
| `loaded` | `new Map()` | [L33](assets/project-resources.js#L33) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(engine, builtins, read, modelLinks=async()=>[], {textureCache=null}={})` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L33](assets/project-resources.js#L33) |
| `async prepareEnvironmentSettings(settings, signal)` | Prepara environment settings. | [L34](assets/project-resources.js#L34) |
| `async prepare(document, session=null, signal)` | Prepara el objeto. | [L39](assets/project-resources.js#L39) |
| `async playAudio(actant, {signal,reuseActive=false}={})` | Audio references are authored metadata, not resident renderer resources. | [L65](assets/project-resources.js#L65) |
| `async buildMaterial(document, previous=null, read=this.read, signal)` | Construye material. | [L85](assets/project-resources.js#L85) |
| `async prepareHDR(file, {signal,includeSky=true,includeIBL=true,profileSize=IBL_SIZES.at(-1)}={})` | Prepara hdr. | [L116](assets/project-resources.js#L116) |
| `async prepareEnvironment(file, {signal,includeSky=true,includeIBL=true,profileSize=IBL_SIZES.at(-1)}={})` | Prepara environment. | [L124](assets/project-resources.js#L124) |
| `async load(id, {signal,forPreview=false,forScene=false,nativeStreaming=false,bakeSource,includeSky=true,lighting}={})` | Carga el objeto. | [L139](assets/project-resources.js#L139) |
| `commitMaterial(id, item, replacement, session)` | Consultar implementación y consumidores; miembro commit material. | [L227](assets/project-resources.js#L227) |
| `releaseUnused(document, history=[])` | materials borrowed by retained GLB templates. | [L238](assets/project-resources.js#L238) |
| `releaseExcept(retained)` | Release preview-only imports (models before their borrowed materials). | [L255](assets/project-resources.js#L255) |
| `dispose()` | Finaliza y libera recursos de el objeto. | [L271](assets/project-resources.js#L271) |


## audio/audio.js

Audio Web Audio y comandos de reproducción; requiere gesto cuando lo exige el navegador.

### AudioClipCommands

Clase del módulo audio.js; Audio Web Audio y comandos de reproducción; requiere gesto cuando lo exige el navegador.

- Fuente: [audio/audio.js:7](audio/audio.js#L7). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `world` | `world` | [L9](audio/audio.js#L9) |
| `beforeCommand` | `beforeCommand` | [L10](audio/audio.js#L10) |
| `queue` | `[]` | [L11](audio/audio.js#L11) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(world, beforeCommand = null)` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L8](audio/audio.js#L8) |
| `get hasPending()` | Comprueba pending. | [L13](audio/audio.js#L13) |
| `enqueue(command, actant = null)` | Consultar implementación y consumidores; miembro enqueue. | [L14](audio/audio.js#L14) |
| `playClip(actant)` | Consultar implementación y consumidores; miembro play clip. | [L19](audio/audio.js#L19) |
| `stopClip(actant)` | Detiene clip. | [L24](audio/audio.js#L24) |
| `setClipBusVolume(bus, volume)` | Establece clip bus volume. | [L29](audio/audio.js#L29) |
| `invalidate(actant)` | Consultar implementación y consumidores; miembro invalidate. | [L33](audio/audio.js#L33) |
| `drain()` | Consultar implementación y consumidores; miembro drain. | [L36](audio/audio.js#L36) |

### AudioSystem

Clase del módulo audio.js; Audio Web Audio y comandos de reproducción; requiere gesto cuando lo exige el navegador.

- Fuente: [audio/audio.js:64](audio/audio.js#L64). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `world` | `world` | [L66](audio/audio.js#L66) |
| `resourcePolicy` | `resourcePolicy` | [L67](audio/audio.js#L67) |
| `context` | `null` | [L68](audio/audio.js#L68) |
| `unlocked` | `false` | [L69](audio/audio.js#L69) |
| `remoteMatrices` | `null` | [L70](audio/audio.js#L70) |
| `active` | `new Map()` | [L71](audio/audio.js#L71) |
| `buses` | `new Map()` | [L72](audio/audio.js#L72) |
| `disposed` | `false` | [L73](audio/audio.js#L73) |
| `clipCommands` | `new AudioClipCommands(world)` | [L74](audio/audio.js#L74) |
| `pendingClips` | `new Map()` | [L75](audio/audio.js#L75) |
| `pendingBusVolumes` | `new Map()` | [L76](audio/audio.js#L76) |
| `clipLoad` | `null` | [L77](audio/audio.js#L77) |
| `clipLoader` | `null` | [L78](audio/audio.js#L78) |
| `clipFailure` | `null` | [L79](audio/audio.js#L79) |
| `master` | `ctx.createGain()` (actualización) | [L175](audio/audio.js#L175) |
| `disposal` | `ctx ? ctx.close() : Promise.resolve()` (actualización) | [L325](audio/audio.js#L325) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(world, resourcePolicy = null)` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L65](audio/audio.js#L65) |
| `playClip(actant)` | requests never return native AudioBufferSourceNodes to gameplay scripts. | [L83](audio/audio.js#L83) |
| `stopClip(actant)` | Detiene clip. | [L84](audio/audio.js#L84) |
| `setClipBusVolume(bus, volume)` | Establece clip bus volume. | [L85](audio/audio.js#L85) |
| `get needsUpdate()` | Consultar implementación y consumidores; miembro needs update. | [L86](audio/audio.js#L86) |
| `cancelPendingClip(actant)` | Cancela pending clip. | [L87](audio/audio.js#L87) |
| `cancelClipCommands()` | Cancela clip commands. | [L91](audio/audio.js#L91) |
| `acceptClipCommands(batch, remote = false)` | Consultar implementación y consumidores; miembro accept clip commands. | [L96](audio/audio.js#L96) |
| `fixedStep()` | steps occur before the next presentation. No native decode in this phase. | [L125](audio/audio.js#L125) |
| `updateClips(allowPlayback)` | Actualiza clips. | [L132](audio/audio.js#L132) |
| `get voiceLimit()` | Consultar implementación y consumidores; miembro voice limit. | [L148](audio/audio.js#L148) |
| `get pcmBudget()` | Consultar implementación y consumidores; miembro pcm budget. | [L151](audio/audio.js#L151) |
| `get activePCMBytes()` | Consultar implementación y consumidores; miembro active pcmbytes. | [L155](audio/audio.js#L155) |
| `countPCMBytes(replacing = null, candidate = null)` | Consultar implementación y consumidores; miembro count pcmbytes. | [L158](audio/audio.js#L158) |
| `async unlock()` | Consultar implementación y consumidores; miembro unlock. | [L168](audio/audio.js#L168) |
| `async decode(arrayBuffer)` | Consultar implementación y consumidores; miembro decode. | [L190](audio/audio.js#L190) |
| `bus(name)` | Consultar implementación y consumidores; miembro bus. | [L196](audio/audio.js#L196) |
| `setBusVolume(name, volume)` | Establece bus volume. | [L207](audio/audio.js#L207) |
| `play(actant, buffer, options = {})` | Consultar implementación y consumidores; miembro play. | [L211](audio/audio.js#L211) |
| `disconnectVoice(voice)` | Consultar implementación y consumidores; miembro disconnect voice. | [L259](audio/audio.js#L259) |
| `stop(actant)` | Detiene el objeto. | [L265](audio/audio.js#L265) |
| `updateVoice(actant, voice)` | Actualiza voice. | [L272](audio/audio.js#L272) |
| `update({allowPlayback=true}={})` | Actualiza el objeto. | [L283](audio/audio.js#L283) |
| `dispose()` | Finaliza y libera recursos de el objeto. | [L314](audio/audio.js#L314) |


## core/clock.js

Identidad, tiempo, protocolo y escena. Los objetos lógicos de gameplay viven en el Worker; no escribir las proyecciones Main.

### Clock

Reloj de simulación con paso fijo, deuda, frecuencia objetivo y escalado temporal. En la rama 0.10 sólo el Worker lo posee en producción.

- Fuente: [core/clock.js:25](core/clock.js#L25). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `step` | `1/fixedHz` | [L28](core/clock.js#L28) |
| `runtimePolicy` | `runtimePolicy` | [L28](core/clock.js#L28) |
| `bestEffort` | `runtimePolicy==='best-effort'` | [L28](core/clock.js#L28) |
| `maxSteps` | `maxSteps` | [L29](core/clock.js#L29) |
| `maxDebt` | `maxDebt` | [L29](core/clock.js#L29) |
| `stepLimit` | `this.bestEffort?Math.min(maxSteps,BEST_EFFORT_MAX_FIXED_STEPS):maxSteps` | [L30](core/clock.js#L30) |
| `maxFrameDelta` | `this.bestEffort?Math.min(maxDebt,BEST_EFFORT_MAX_DEBT_STEPS*this.step):null` | [L30](core/clock.js#L30) |
| `last` | `null` (actualización) | [L34](core/clock.js#L34) |
| `acc` | `this.renderAcc=this.elapsed=this.realElapsed=0` (actualización) | [L34](core/clock.js#L34) |
| `renderAcc` | `this.elapsed=this.realElapsed=0` (actualización) | [L34](core/clock.js#L34) |
| `elapsed` | `this.realElapsed=0` (actualización) | [L34](core/clock.js#L34) |
| `realElapsed` | `0` (actualización) | [L34](core/clock.js#L34) |
| `time` | `this.unscaledTime=this.fixedTime=this.droppedTime=0` (actualización) | [L35](core/clock.js#L35) |
| `unscaledTime` | `this.fixedTime=this.droppedTime=0` (actualización) | [L35](core/clock.js#L35) |
| `fixedTime` | `this.droppedTime=0` (actualización) | [L35](core/clock.js#L35) |
| `droppedTime` | `0` (actualización) | [L35](core/clock.js#L35) |
| `frame` | `this.fixedFrame=this.lastSteps=0` (actualización) | [L36](core/clock.js#L36) |
| `fixedFrame` | `this.lastSteps=0` (actualización) | [L36](core/clock.js#L36) |
| `lastSteps` | `0` (actualización) | [L36](core/clock.js#L36) |
| `budgetLimitedTicks` | `0` (actualización) | [L36](core/clock.js#L36) |
| `rafTicks` | `this.pacingSkips=this.frameRafTicks=this.frameRafMaxGapMs=0` (actualización) | [L37](core/clock.js#L37) |
| `pacingSkips` | `this.frameRafTicks=this.frameRafMaxGapMs=0` (actualización) | [L37](core/clock.js#L37) |
| `frameRafTicks` | `this.frameRafMaxGapMs=0` (actualización) | [L37](core/clock.js#L37) |
| `frameRafMaxGapMs` | `0` (actualización) | [L37](core/clock.js#L37) |
| `presentationSkips` | `0` (actualización) | [L38](core/clock.js#L38) |
| `presentedFixedTime` | `0` (actualización) | [L38](core/clock.js#L38) |
| `presentation` | `{}` (actualización) | [L38](core/clock.js#L38) |
| `simulation` | `{}` (actualización) | [L38](core/clock.js#L38) |
| `current` | `this.presentation` (actualización) | [L38](core/clock.js#L38) |
| `fps` | `fps` (actualización) | [L42](core/clock.js#L42) |
| `interval` | `fps?1/fps:0` (actualización) | [L42](core/clock.js#L42) |
| `timeScale` | `scale` (actualización) | [L43](core/clock.js#L43) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(options={})` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L26](core/clock.js#L26) |
| `reset()` | Reinicia el objeto. | [L33](core/clock.js#L33) |
| `rebase()` | Stop/background: preserve the game timeline, never simulate the inactive interval. | [L41](core/clock.js#L41) |
| `setFPS(fps)` | Establece fps. | [L42](core/clock.js#L42) |
| `setTimeScale(scale)` | Establece time scale. | [L43](core/clock.js#L43) |
| `publish(out, dt, real, fixed)` | Consultar implementación y consumidores; miembro publish. | [L44](core/clock.js#L44) |
| `report()` | Devuelve informe de el objeto. | [L51](core/clock.js#L51) |
| `tick(now, fixed, render, {canStep,canPresent,manualFrame=false,simulationPresentation=false,onTick}={})` | Consultar implementación y consumidores; miembro tick. | [L52](core/clock.js#L52) |
| `present(render, simulationPresentation=false)` | Consultar implementación y consumidores; miembro present. | [L88](core/clock.js#L88) |


## core/cooperative-work.js

Identidad, tiempo, protocolo y escena. Los objetos lógicos de gameplay viven en el Worker; no escribir las proyecciones Main.

### CooperativeWork

Yield to a real task (not just a resolved Promise, which can starve rAF).

- Fuente: [core/cooperative-work.js:13](core/cooperative-work.js#L13). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `engine` | `engine` | [L15](core/cooperative-work.js#L15) |
| `controller` | `new AbortController()` | [L15](core/cooperative-work.js#L15) |
| `signal` | `this.controller.signal` | [L15](core/cooperative-work.js#L15) |
| `now` | `now` | [L15](core/cooperative-work.js#L15) |
| `yieldTask` | `yieldTask` | [L15](core/cooperative-work.js#L15) |
| `normalYieldTask` | `normalYieldTask` | [L15](core/cooperative-work.js#L15) |
| `geometryPreparation` | `{sourceBytes:0,viewBytes:0,copiedBytes:0,maxCopyBytes:0,decodedAllocationBytes:0,decodedAvoidedBytes:0,reductions:0,growths:0,uploadWrites:0,uploadMaxWriteBytes:0,uploadMinWri…` | [L15](core/cooperative-work.js#L15) |
| `inputReserved` | `0` | [L16](core/cooperative-work.js#L16) |
| `peakInputReserved` | `0` | [L16](core/cooperative-work.js#L16) |
| `decodedBytes` | `0` | [L16](core/cooperative-work.js#L16) |
| `decodedReserved` | `0` | [L16](core/cooperative-work.js#L16) |
| `peakDecodedReserved` | `0` | [L16](core/cooperative-work.js#L16) |
| `started` | `now()` | [L16](core/cooperative-work.js#L16) |
| `sliceMs` | `0` | [L16](core/cooperative-work.js#L16) |
| `maxSliceMs` | `0` | [L16](core/cooperative-work.js#L16) |
| `yields` | `0` | [L16](core/cooperative-work.js#L16) |
| `stages` | `{}` | [L16](core/cooperative-work.js#L16) |
| `waits` | `{}` | [L16](core/cooperative-work.js#L16) |
| `activeWait` | `null` | [L16](core/cooperative-work.js#L16) |
| `slowOperations` | `[]` | [L16](core/cooperative-work.js#L16) |
| `slowOperationsDropped` | `0` | [L16](core/cooperative-work.js#L16) |
| `frameIntervals` | `0` | [L16](core/cooperative-work.js#L16) |
| `maxFrameIntervalMs` | `0` | [L16](core/cooperative-work.js#L16) |
| `framesOverBudget` | `0` | [L16](core/cooperative-work.js#L16) |
| `textureTransfers` | `{rgbaWrites:0,rgbaMaxWriteBytes:0,rgbaMinWriteBytes:0,rgbaReductions:0,rgbaGrowths:0,rasterScratchBytes:0,rasterScratchReads:0,diskScratchBytes:0,diskScratchReads:0,diskWrites…` | [L16](core/cooperative-work.js#L16) |
| `texturePreparation` | `{rasterSlowHandoffs:0,rasterHandoffMs:0,workerReceiveMaxMs:0,workerLifetimePostMessageMaxMs:0,workerLifetimeCreateMaxMs:0,hashWorkerJobs:0,hashDirectJobs:0,hashBudgetFallbacks…` | [L16](core/cooperative-work.js#L16) |
| `lastOperation` | `{stage,ms,startedAt:start,endedAt}` (actualización) | [L33](core/cooperative-work.js#L33) |
| `maxOperation` | `this.lastOperation` (actualización) | [L33](core/cooperative-work.js#L33) |
| `lastWait` | `{stage,ms,startedAt:start,endedAt}` (actualización) | [L37](core/cooperative-work.js#L37) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(engine, {now=()=>performance.now(), yieldTask=()=>globalThis.scheduler?.yield?globalThis.scheduler.yield():new Promise(resolve=>setTimeout(resolve,0)), normalYieldTask=yieldToTask}={})` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L14](core/cooperative-work.js#L14) |
| `get budgetMs()` | Consultar implementación y consumidores; miembro budget ms. | [L18](core/cooperative-work.js#L18) |
| `adjustInputBytes(delta)` | Consultar implementación y consumidores; miembro adjust input bytes. | [L19](core/cooperative-work.js#L19) |
| `releaseInput()` | Libera o programa retiro de input. | [L23](core/cooperative-work.js#L23) |
| `reserveDecoded(bytes)` | Geometry and retained data stay charged; explicitly scoped temporary images can be released. | [L25](core/cooperative-work.js#L25) |
| `releaseDecoded(bytes=this.decodedReserved)` | Libera o programa retiro de decoded. | [L30](core/cooperative-work.js#L30) |
| `abort(reason)` | Consultar implementación y consumidores; miembro abort. | [L31](core/cooperative-work.js#L31) |
| `check()` | Consultar implementación y consumidores; miembro check. | [L32](core/cooperative-work.js#L32) |
| `run(stage, fn)` | Consultar implementación y consumidores; miembro run. | [L33](core/cooperative-work.js#L33) |
| `async wait(stage, fn, check=true)` | Consultar implementación y consumidores; miembro wait. | [L34](core/cooperative-work.js#L34) |
| `checkpoint(force=false, normalPriority=false)` | Consultar implementación y consumidores; miembro checkpoint. | [L39](core/cooperative-work.js#L39) |
| `async iterate(stage, iterator)` | Consultar implementación y consumidores; miembro iterate. | [L47](core/cooperative-work.js#L47) |
| `observeFrame(dt)` | Consultar implementación y consumidores; miembro observe frame. | [L48](core/cooperative-work.js#L48) |
| `report()` | Devuelve informe de el objeto. | [L49](core/cooperative-work.js#L49) |


## core/frame-diagnostics.js

Identidad, tiempo, protocolo y escena. Los objetos lógicos de gameplay viven en el Worker; no escribir las proyecciones Main.

### FrameDiagnostics

Lifetime counters plus bounded rare-event records, not display timestamps.

- Fuente: [core/frame-diagnostics.js:3](core/frame-diagnostics.js#L3). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `limit` | `limit` | [L6](core/frame-diagnostics.js#L6) |
| `active` | `false` | [L6](core/frame-diagnostics.js#L6) |
| `observer` | `null` | [L6](core/frame-diagnostics.js#L6) |
| `support` | `'none'` | [L6](core/frame-diagnostics.js#L6) |
| `events` | `[]` (actualización) | [L9](core/frame-diagnostics.js#L9) |
| `browser` | `[]` (actualización) | [L9](core/frame-diagnostics.js#L9) |
| `marks` | `[]` (actualización) | [L9](core/frame-diagnostics.js#L9) |
| `callbacks` | `0` (actualización) | [L9](core/frame-diagnostics.js#L9) |
| `renders` | `0` (actualización) | [L9](core/frame-diagnostics.js#L9) |
| `movingFrames` | `0` (actualización) | [L9](core/frame-diagnostics.js#L9) |
| `callbackOver25` | `0` (actualización) | [L10](core/frame-diagnostics.js#L10) |
| `callbackOver50` | `0` (actualización) | [L10](core/frame-diagnostics.js#L10) |
| `renderOverBudget` | `0` (actualización) | [L10](core/frame-diagnostics.js#L10) |
| `renderOver50` | `0` (actualización) | [L10](core/frame-diagnostics.js#L10) |
| `movingOverBudget` | `0` (actualización) | [L10](core/frame-diagnostics.js#L10) |
| `maxCallbackGap` | `0` (actualización) | [L11](core/frame-diagnostics.js#L11) |
| `maxStampGap` | `0` (actualización) | [L11](core/frame-diagnostics.js#L11) |
| `maxRenderGap` | `0` (actualización) | [L11](core/frame-diagnostics.js#L11) |
| `maxTickMs` | `0` (actualización) | [L11](core/frame-diagnostics.js#L11) |
| `maxHudMs` | `0` (actualización) | [L11](core/frame-diagnostics.js#L11) |
| `maxStreamingMs` | `0` (actualización) | [L11](core/frame-diagnostics.js#L11) |
| `hudUpdates` | `0` (actualización) | [L11](core/frame-diagnostics.js#L11) |
| `browserCount` | `0` (actualización) | [L11](core/frame-diagnostics.js#L11) |
| `browserObserverCalls` | `0` (actualización) | [L11](core/frame-diagnostics.js#L11) |
| `browserObserverTotalMs` | `0` (actualización) | [L11](core/frame-diagnostics.js#L11) |
| `browserObserverMaxMs` | `0` (actualización) | [L11](core/frame-diagnostics.js#L11) |
| `entry` | `this.stamp=this.renderEntry=this.renderStamp=this.target=this.previousVersion=this.previousCamera=null` (actualización) | [L13](core/frame-diagnostics.js#L13) |
| `stamp` | `this.renderEntry=this.renderStamp=this.target=this.previousVersion=this.previousCamera=null` (actualización) | [L13](core/frame-diagnostics.js#L13) |
| `renderEntry` | `this.renderStamp=this.target=this.previousVersion=this.previousCamera=null` (actualización) | [L13](core/frame-diagnostics.js#L13) |
| `renderStamp` | `this.target=this.previousVersion=this.previousCamera=null` (actualización) | [L13](core/frame-diagnostics.js#L13) |
| `target` | `this.previousVersion=this.previousCamera=null` (actualización) | [L13](core/frame-diagnostics.js#L13) |
| `previousVersion` | `this.previousCamera=null` (actualización) | [L13](core/frame-diagnostics.js#L13) |
| `previousCamera` | `null` (actualización) | [L13](core/frame-diagnostics.js#L13) |
| `previousWork` | `0` (actualización) | [L13](core/frame-diagnostics.js#L13) |
| `previousHUD` | `0` (actualización) | [L13](core/frame-diagnostics.js#L13) |
| `previousStreaming` | `0` (actualización) | [L13](core/frame-diagnostics.js#L13) |
| `hudMs` | `0` (actualización) | [L13](core/frame-diagnostics.js#L13) |
| `streamingMs` | `0` (actualización) | [L13](core/frame-diagnostics.js#L13) |
| `previousShadowDraws` | `null` (actualización) | [L13](core/frame-diagnostics.js#L13) |
| `previousDraws` | `null` (actualización) | [L13](core/frame-diagnostics.js#L13) |
| `previousSerial` | `null` (actualización) | [L13](core/frame-diagnostics.js#L13) |
| `lastCallbackGap` | `this.lastStampGap=this.lastRenderGap=this.lastMoving=this.lastGpuMs=this.lastGpuAt=this.lastGpuFrame=null` (actualización) | [L13](core/frame-diagnostics.js#L13) |
| `lastStampGap` | `this.lastRenderGap=this.lastMoving=this.lastGpuMs=this.lastGpuAt=this.lastGpuFrame=null` (actualización) | [L13](core/frame-diagnostics.js#L13) |
| `lastRenderGap` | `this.lastMoving=this.lastGpuMs=this.lastGpuAt=this.lastGpuFrame=null` (actualización) | [L13](core/frame-diagnostics.js#L13) |
| `lastMoving` | `this.lastGpuMs=this.lastGpuAt=this.lastGpuFrame=null` (actualización) | [L13](core/frame-diagnostics.js#L13) |
| `lastGpuMs` | `this.lastGpuAt=this.lastGpuFrame=null` (actualización) | [L13](core/frame-diagnostics.js#L13) |
| `lastGpuAt` | `this.lastGpuFrame=null` (actualización) | [L13](core/frame-diagnostics.js#L13) |
| `lastGpuFrame` | `null` (actualización) | [L13](core/frame-diagnostics.js#L13) |
| `since` | `now` (actualización) | [L16](core/frame-diagnostics.js#L16) |
| `deferredBrowser` | `null` (actualización) | [L16](core/frame-diagnostics.js#L16) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(limit=64)` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L4](core/frame-diagnostics.js#L4) |
| `reset()` | Reinicia el objeto. | [L8](core/frame-diagnostics.js#L8) |
| `rebase()` | Consultar implementación y consumidores; miembro rebase. | [L13](core/frame-diagnostics.js#L13) |
| `push(list, event)` | Consultar implementación y consumidores; miembro push. | [L14](core/frame-diagnostics.js#L14) |
| `start(now=performance.now(), {deferBrowser=false}={})` | Inicia el objeto. | [L15](core/frame-diagnostics.js#L15) |
| `capture(entries)` | Captura el objeto. | [L25](core/frame-diagnostics.js#L25) |
| `browserRecords()` | Consultar implementación y consumidores; miembro browser records. | [L36](core/frame-diagnostics.js#L36) |
| `stop()` | Detiene el objeto. | [L48](core/frame-diagnostics.js#L48) |
| `begin(stamp, entry)` | Consultar implementación y consumidores; miembro begin. | [L58](core/frame-diagnostics.js#L58) |
| `rendered(camera, fps, stats, serial)` | Consultar implementación y consumidores; miembro rendered. | [L64](core/frame-diagnostics.js#L64) |
| `hud(ms)` | Consultar implementación y consumidores; miembro hud. | [L72](core/frame-diagnostics.js#L72) |
| `streaming(ms)` | Consultar implementación y consumidores; miembro streaming. | [L73](core/frame-diagnostics.js#L73) |
| `end(now)` | Consultar implementación y consumidores; miembro end. | [L74](core/frame-diagnostics.js#L74) |
| `mark(now=performance.now())` | Marca el objeto. | [L75](core/frame-diagnostics.js#L75) |
| `report()` | Devuelve informe de el objeto. | [L76](core/frame-diagnostics.js#L76) |


## core/input.js

Identidad, tiempo, protocolo y escena. Los objetos lógicos de gameplay viven en el Worker; no escribir las proyecciones Main.

### SimulationInput

Entrada recibida por la simulación, consumible por cámara y scripts.

- Fuente: [core/input.js:26](core/input.js#L26). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `hasFocus` | `false` (actualización) | [L29](core/input.js#L29) |
| `character` | `{x:0,z:0,jump:false}` (actualización) | [L30](core/input.js#L30) |
| `camera` | `{x:0,y:0,z:0,dx:0,dy:0,wheel:0,buttons:0,locked:false,fast:false,touchActive:false,touchMove:false,touchLook:false}` (actualización) | [L31](core/input.js#L31) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor()` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L27](core/input.js#L27) |
| `clear()` | Limpia el objeto. | [L28](core/input.js#L28) |
| `accept(sample)` | Consultar implementación y consumidores; miembro accept. | [L33](core/input.js#L33) |
| `focused()` | Consultar implementación y consumidores; miembro focused. | [L48](core/input.js#L48) |
| `pointerLocked()` | Consultar implementación y consumidores; miembro pointer locked. | [L49](core/input.js#L49) |
| `mouseButtons()` | Consultar implementación y consumidores; miembro mouse buttons. | [L50](core/input.js#L50) |
| `touchNavigationActive()` | Consultar implementación y consumidores; miembro touch navigation active. | [L51](core/input.js#L51) |
| `readCharacterControls()` | Lee character controls. | [L52](core/input.js#L52) |
| `readCameraControls()` | Lee camera controls. | [L53](core/input.js#L53) |

### Input

Entrada del navegador vinculada al canvas; el Worker consume entradas mediante el protocolo.

- Fuente: [core/input.js:65](core/input.js#L65). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `canvas` | `canvas` | [L67](core/input.js#L67) |
| `keys` | `new Set()` | [L68](core/input.js#L68) |
| `pointers` | `new Map()` | [L69](core/input.js#L69) |
| `events` | `new AbortController()` | [L70](core/input.js#L70) |
| `cameraDX` | `event.clientX-pointer.x` | [L120](core/input.js#L120) |
| `cameraDY` | `event.clientY-pointer.y` | [L120](core/input.js#L120) |
| `cameraWheel` | `event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?canvas.clientHeight:1)` | [L126](core/input.js#L126) |
| `touchEnabled` | `false` | [L72](core/input.js#L72) |
| `touchLayout` | `defaultTouchLayout` | [L72](core/input.js#L72) |
| `moveTouch` | `pointer` | [L105](core/input.js#L105) |
| `lookTouch` | `pointer` | [L108](core/input.js#L108) |
| `jumpTouch` | `pointer` | [L107](core/input.js#L107) |
| `touchDX` | `event.clientX-pointer.x` | [L119](core/input.js#L119) |
| `touchDY` | `event.clientY-pointer.y` | [L119](core/input.js#L119) |
| `touchJump` | `true` | [L107](core/input.js#L107) |
| `navigator` | `doc?.defaultView?.navigator` | [L78](core/input.js#L78) |
| `jumpPressed` | `true` | [L89](core/input.js#L89) |
| `lockRequest` | `pending` (actualización) | [L156](core/input.js#L156) |
| `previousTouchAction` | `style.touchAction` (actualización) | [L182](core/input.js#L182) |
| `padJump` | `null` (actualización) | [L211](core/input.js#L211) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(canvas)` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L66](core/input.js#L66) |
| `isDown(code)` | Comprueba down. | [L133](core/input.js#L133) |
| `getPointer(id)` | Consulta pointer. | [L134](core/input.js#L134) |
| `getGamepad(index = 0)` | Consulta gamepad. | [L135](core/input.js#L135) |
| `focused()` | Consultar implementación y consumidores; miembro focused. | [L139](core/input.js#L139) |
| `pointerLocked()` | Consultar implementación y consumidores; miembro pointer locked. | [L143](core/input.js#L143) |
| `async requestPointerLock()` | Solicita pointer lock. | [L144](core/input.js#L144) |
| `exitPointerLock()` | Consultar implementación y consumidores; miembro exit pointer lock. | [L171](core/input.js#L171) |
| `mouseButtons()` | Consultar implementación y consumidores; miembro mouse buttons. | [L172](core/input.js#L172) |
| `setTouchControls(enabled=true, layout=defaultTouchLayout)` | Opt-in canvas gestures; raw pointers remain available to custom UI. | [L174](core/input.js#L174) |
| `touchMovement()` | Consultar implementación y consumidores; miembro touch movement. | [L186](core/input.js#L186) |
| `touchNavigationActive()` | Consultar implementación y consumidores; miembro touch navigation active. | [L193](core/input.js#L193) |
| `readCameraControls()` | Lee camera controls. | [L194](core/input.js#L194) |
| `readCharacterControls()` | World-space LH axes; keyboard, then held touch stick, then gamepad. | [L208](core/input.js#L208) |
| `captureSimulationControls()` | Call only when the transport can accept a sample; these readers consume edges. | [L237](core/input.js#L237) |
| `clear()` | Limpia el objeto. | [L240](core/input.js#L240) |
| `dispose()` | Finaliza y libera recursos de el objeto. | [L254](core/input.js#L254) |


## core/physics-presentation.js

Identidad, tiempo, protocolo y escena. Los objetos lógicos de gameplay viven en el Worker; no escribir las proyecciones Main.

### PhysicsPresentation

Optional TRS interpolation. Simulation transforms remain authoritative.

- Fuente: [core/physics-presentation.js:3](core/physics-presentation.js#L3). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `world` | `world` | [L5](core/physics-presentation.js#L5) |
| `cache` | `new WeakMap()` | [L6](core/physics-presentation.js#L6) |
| `records` | `[]` | [L7](core/physics-presentation.js#L7) |
| `frame` | `-1` | [L8](core/physics-presentation.js#L8) |
| `serial` | `0` | [L9](core/physics-presentation.js#L9) |
| `quatBefore` | `new Float64Array(4)` | [L10](core/physics-presentation.js#L10) |
| `quatAfter` | `new Float64Array(4)` | [L10](core/physics-presentation.js#L10) |
| `rateRecords` | `new Map()` | [L11](core/physics-presentation.js#L11) |
| `rateTime` | `0` | [L12](core/physics-presentation.js#L12) |
| `rateStep` | `0` | [L12](core/physics-presentation.js#L12) |
| `origin` | `this.world.originShifts` (actualización) | [L47](core/physics-presentation.js#L47) |
| `visualCamera` | `camera` (actualización) | [L183](core/physics-presentation.js#L183) |
| `visualTarget` | `target` (actualización) | [L183](core/physics-presentation.js#L183) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(world)` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L4](core/physics-presentation.js#L4) |
| `startStep(time, dt)` | Inicia step. | [L15](core/physics-presentation.js#L15) |
| `cancelRate(t, kind)` | Cancela rate. | [L23](core/physics-presentation.js#L23) |
| `recordRate(t, kind, before, dt)` | Consultar implementación y consumidores; miembro record rate. | [L30](core/physics-presentation.js#L30) |
| `rateValue(r, time)` | Consultar implementación y consumidores; miembro rate value. | [L43](core/physics-presentation.js#L43) |
| `capture(physics, frame, bodies=this.world.query('rigidbody'), characters=this.world.query('character'))` | Captura el objeto. | [L44](core/physics-presentation.js#L44) |
| `captureActant(actant, controller=null, index=this.records.length)` | Captura actant. | [L67](core/physics-presentation.js#L67) |
| `captureCamera(camera)` | Captura camera. | [L80](core/physics-presentation.js#L80) |
| `read(out, t)` | Lee el objeto. | [L85](core/physics-presentation.js#L85) |
| `matches(values, t)` | Consultar implementación y consumidores; miembro matches. | [L91](core/physics-presentation.js#L91) |
| `complete()` | Consultar implementación y consumidores; miembro complete. | [L97](core/physics-presentation.js#L97) |
| `begin(alpha, frame, manual=false)` | Consultar implementación y consumidores; miembro begin. | [L109](core/physics-presentation.js#L109) |
| `markBranch(actant, epoch, local=null)` | Marca branch. | [L172](core/physics-presentation.js#L172) |
| `cameraPose(camera, local, target)` | Consultar implementación y consumidores; miembro camera pose. | [L179](core/physics-presentation.js#L179) |
| `cameraView(camera)` | Consultar implementación y consumidores; miembro camera view. | [L185](core/physics-presentation.js#L185) |
| `end()` | Consultar implementación y consumidores; miembro end. | [L186](core/physics-presentation.js#L186) |
| `reset()` | Reinicia el objeto. | [L187](core/physics-presentation.js#L187) |


## core/scene-manager.js

Identidad, tiempo, protocolo y escena. Los objetos lógicos de gameplay viven en el Worker; no escribir las proyecciones Main.

### SceneManager

Administra escenas, prefabs y sus ciclos de vida dentro de la autoridad que lo utiliza.

- Fuente: [core/scene-manager.js:7](core/scene-manager.js#L7). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `roots` | `new Set()` | [L8](core/scene-manager.js#L8) |
| `assets` | `new WeakMap()` | [L9](core/scene-manager.js#L9) |
| `settings` | `new WeakMap()` | [L10](core/scene-manager.js#L10) |
| `settingsRevision` | `0` | [L11](core/scene-manager.js#L11) |
| `pending` | `null` | [L12](core/scene-manager.js#L12) |
| `busy` | `false` | [L13](core/scene-manager.js#L13) |
| `disposed` | `false` | [L14](core/scene-manager.js#L14) |
| `current` | `null` | [L15](core/scene-manager.js#L15) |
| `prefabs` | `null` | [L16](core/scene-manager.js#L16) |
| `deferred` | `null` | [L17](core/scene-manager.js#L17) |
| `requestPrefab` | `null` | [L18](core/scene-manager.js#L18) |
| `prefabPending` | `null` | [L19](core/scene-manager.js#L19) |
| `prefabFailures` | `null` | [L20](core/scene-manager.js#L20) |
| `engine` | `engine` | [L21](core/scene-manager.js#L21) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(engine)` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L21](core/scene-manager.js#L21) |
| `get current()` | Consultar implementación y consumidores; miembro current. | [L22](core/scene-manager.js#L22) |
| `get settings()` | Consultar implementación y consumidores; miembro settings. | [L23](core/scene-manager.js#L23) |
| `get settingsRevision()` | Consultar implementación y consumidores; miembro settings revision. | [L24](core/scene-manager.js#L24) |
| `configureSettings(input)` | Settings changes are explicit, not detected by scanning properties each step. | [L26](core/scene-manager.js#L26) |
| `get loaded()` | Consultar implementación y consumidores; miembro loaded. | [L33](core/scene-manager.js#L33) |
| `requireIdle()` | Consultar implementación y consumidores; miembro require idle. | [L38](core/scene-manager.js#L38) |
| `load(document, options={})` | Carga el objeto. | [L42](core/scene-manager.js#L42) |
| `setPrefabCatalog(entries, assets, {deferred=[],request=null}={})` | Establece prefab catalog. | [L46](core/scene-manager.js#L46) |
| `requestPrefab(id)` | Never suspend the fixed simulation while the resource owner performs I/O. | [L56](core/scene-manager.js#L56) |
| `registerPreparedPrefab(id, document, assets)` | Consultar implementación y consumidores; miembro register prepared prefab. | [L66](core/scene-manager.js#L66) |
| `rejectPreparedPrefab(id, error)` | Consultar implementación y consumidores; miembro reject prepared prefab. | [L72](core/scene-manager.js#L72) |
| `cancelPreparedPrefab(id)` | previous scene if the destination subsequently fails to load. | [L79](core/scene-manager.js#L79) |
| `resetDeferredPrefabs()` | Reinicia deferred prefabs. | [L84](core/scene-manager.js#L84) |
| `instantiatePrefab(document, {parent=this.current}={})` | v1 codec. No authored GUIDs, additional scene root or asset ownership. | [L92](core/scene-manager.js#L92) |
| `async loadURL(url, options={})` | Carga url. | [L117](core/scene-manager.js#L117) |
| `cancelLoad()` | Cancela load. | [L128](core/scene-manager.js#L128) |
| `commit(document, {assets=new Map(),additive=false,activateCamera=!additive,prepareScripts=false,validateGameplay=false,requireCamera=false}={})` | Consultar implementación y consumidores; miembro commit. | [L129](core/scene-manager.js#L129) |
| `cameraIn(root)` | Consultar implementación y consumidores; miembro camera in. | [L159](core/scene-manager.js#L159) |
| `forget(root)` | Consultar implementación y consumidores; miembro forget. | [L163](core/scene-manager.js#L163) |
| `remove(root)` | Elimina el objeto. | [L167](core/scene-manager.js#L167) |
| `unload(root=this.current)` | Descarga el objeto. | [L178](core/scene-manager.js#L178) |
| `clear()` | Limpia el objeto. | [L184](core/scene-manager.js#L184) |
| `dispose()` | Finaliza y libera recursos de el objeto. | [L192](core/scene-manager.js#L192) |


## core/scripts.js

Identidad, tiempo, protocolo y escena. Los objetos lógicos de gameplay viven en el Worker; no escribir las proyecciones Main.

### Script

Clase base de scripts del proyecto; `this.actant`, `this.engine`, `this.attributes` y `this.dt` están ligados a la sesión de simulación.

- Fuente: [core/scripts.js:33](core/scripts.js#L33). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `engine` | `engine` | [L35](core/scripts.js#L35) |
| `actant` | `actant` | [L36](core/scripts.js#L36) |
| `attributes` | `attributes` | [L37](core/scripts.js#L37) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor({ engine, actant, attributes })` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L34](core/scripts.js#L34) |

### ScriptSystem

Clase del módulo scripts.js; Identidad, tiempo, protocolo y escena. Los objetos lógicos de gameplay viven en el Worker; no escribir las proyecciones Main.

- Fuente: [core/scripts.js:40](core/scripts.js#L40). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `engine` | `engine` | [L42](core/scripts.js#L42) |
| `records` | `new Map()` | [L43](core/scripts.js#L43) |
| `types` | `new Map()` | [L44](core/scripts.js#L44) |
| `sources` | `new Map()` | [L45](core/scripts.js#L45) |
| `disposed` | `false` | [L46](core/scripts.js#L46) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(engine)` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L41](core/scripts.js#L41) |
| `register(asset, Type, file = null)` | Consultar implementación y consumidores; miembro register. | [L48](core/scripts.js#L48) |
| `unregister(asset)` | Consultar implementación y consumidores; miembro unregister. | [L54](core/scripts.js#L54) |
| `clearRegistrations()` | Limpia registrations. | [L55](core/scripts.js#L55) |
| `prepare(root, {validateOnly=false}={})` | Explicit preparation before simulation. Never load project source in the ECS. | [L57](core/scripts.js#L57) |
| `add(actant, Type, attributes = {}, enabled = true)` | Añade el objeto. | [L77](core/scripts.js#L77) |
| `remove(actant, entry)` | Elimina el objeto. | [L86](core/scripts.js#L86) |
| `attached(r)` | Consultar implementación y consumidores; miembro attached. | [L92](core/scripts.js#L92) |
| `active(r)` | Consultar implementación y consumidores; miembro active. | [L95](core/scripts.js#L95) |
| `deactivate(r)` | Consultar implementación y consumidores; miembro deactivate. | [L98](core/scripts.js#L98) |
| `destroy(r)` | Destruye el objeto. | [L104](core/scripts.js#L104) |
| `releaseDetached()` | Libera o programa retiro de detached. | [L115](core/scripts.js#L115) |
| `sync()` | Consultar implementación y consumidores; miembro sync. | [L118](core/scripts.js#L118) |
| `step(dt)` | Consultar implementación y consumidores; miembro step. | [L142](core/scripts.js#L142) |
| `clear({detach=false}={})` | Limpia el objeto. | [L177](core/scripts.js#L177) |
| `dispose()` | Finaliza y libera recursos de el objeto. | [L188](core/scripts.js#L188) |


## core/simulation-worker.js

Identidad, tiempo, protocolo y escena. Los objetos lógicos de gameplay viven en el Worker; no escribir las proyecciones Main.

### SimulationWorker

Cliente de mensajes y ciclo de vida de la simulación; uso interno de la sesión.

- Fuente: [core/simulation-worker.js:5](core/simulation-worker.js#L5). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `worker` | `worker` | [L26](core/simulation-worker.js#L26) |
| `serial` | `0` | [L26](core/simulation-worker.js#L26) |
| `pending` | `null` | [L29](core/simulation-worker.js#L29) |
| `closed` | `false` | [L26](core/simulation-worker.js#L26) |
| `deltaBuffer` | `null` | [L31](core/simulation-worker.js#L31) |
| `deltaId` | `null` | [L31](core/simulation-worker.js#L31) |
| `deltaTopology` | `-1` | [L26](core/simulation-worker.js#L26) |
| `targets` | `data.targets` | [L32](core/simulation-worker.js#L32) |
| `poses` | `data.poses` | [L33](core/simulation-worker.js#L33) |
| `morphs` | `data.morphs` | [L34](core/simulation-worker.js#L34) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `static open(moduleURL, options={})` | Abre el objeto. | [L6](core/simulation-worker.js#L6) |
| `static openScene(scene, {moduleURL,...options}={})` | Scripts, if needed, must be registered by a separately trusted module. | [L11](core/simulation-worker.js#L11) |
| `static async open(moduleURL, options, scene)` | Abre el objeto. | [L15](core/simulation-worker.js#L15) |
| `constructor(worker)` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L25](core/simulation-worker.js#L25) |
| `request(type, data={}, transfer=[])` | Solicita el objeto. | [L41](core/simulation-worker.js#L41) |
| `snapshot(buffer)` | Consultar implementación y consumidores; miembro snapshot. | [L53](core/simulation-worker.js#L53) |
| `sendInput(input)` | browser impulses while another request is in flight. | [L56](core/simulation-worker.js#L56) |
| `visualSnapshot(buffer, alpha)` | An optional explicit fraction is for controlled presentation/diagnostics. | [L64](core/simulation-worker.js#L64) |
| `exchange(buffer, {input=null,visual=false,capture=true,delta=false,alpha}={})` | Combine processed controls and the latest complete snapshot in one bounded request. | [L69](core/simulation-worker.js#L69) |
| `inspectActant(guid)` | Inspecciona actant. | [L98](core/simulation-worker.js#L98) |
| `editActant(guid, patch)` | Consultar implementación y consumidores; miembro edit actant. | [L99](core/simulation-worker.js#L99) |
| `editActants(entries)` | Consultar implementación y consumidores; miembro edit actants. | [L100](core/simulation-worker.js#L100) |
| `pause()` | Pausa el objeto. | [L101](core/simulation-worker.js#L101) |
| `resume()` | Reanuda el objeto. | [L102](core/simulation-worker.js#L102) |
| `step()` | Consultar implementación y consumidores; miembro step. | [L103](core/simulation-worker.js#L103) |
| `async close()` | Graceful teardown runs trusted script lifecycle; dispose remains immediate abort. | [L105](core/simulation-worker.js#L105) |
| `dispose(error=Error('Simulation worker disposed'))` | Finaliza y libera recursos de el objeto. | [L106](core/simulation-worker.js#L106) |


## core/worker-scene-session.js

Identidad, tiempo, protocolo y escena. Los objetos lógicos de gameplay viven en el Worker; no escribir las proyecciones Main.

### WorkerSceneSession

Orquesta la sesión de Worker y presentación asíncrona, aplica snapshots y comandos de edición.

- Fuente: [core/worker-scene-session.js:10](core/worker-scene-session.js#L10). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `engine` | `engine` | [L34](core/worker-scene-session.js#L34) |
| `runtimePolicy` | `engine.simulationConfig.runtimePolicy` | [L34](core/worker-scene-session.js#L34) |
| `client` | `client` | [L34](core/worker-scene-session.js#L34) |
| `projection` | `projection` | [L34](core/worker-scene-session.js#L34) |
| `preparePrefab` | `preparePrefab` | [L34](core/worker-scene-session.js#L34) |
| `deferredPrefabs` | `deferredPrefabs.length?new Set(deferredPrefabs):null` | [L34](core/worker-scene-session.js#L34) |
| `prefabLoad` | `null` | [L34](core/worker-scene-session.js#L34) |
| `inspection` | `null` | [L35](core/worker-scene-session.js#L35) |
| `audioAbort` | `null` | [L35](core/worker-scene-session.js#L35) |
| `audioSequence` | `0` | [L35](core/worker-scene-session.js#L35) |
| `topologyRevisions` | `0` | [L35](core/worker-scene-session.js#L35) |
| `renderedTopologyRevision` | `0` | [L35](core/worker-scene-session.js#L35) |
| `retiredMirrors` | `0` | [L35](core/worker-scene-session.js#L35) |
| `running` | `false` | [L35](core/worker-scene-session.js#L35) |
| `closed` | `false` | [L35](core/worker-scene-session.js#L35) |
| `closing` | `false` | [L35](core/worker-scene-session.js#L35) |
| `busy` | `null` | [L35](core/worker-scene-session.js#L35) |
| `inFlight` | `null` | [L35](core/worker-scene-session.js#L35) |
| `raf` | `null` | [L35](core/worker-scene-session.js#L35) |
| `lastOpportunity` | `null` | [L36](core/worker-scene-session.js#L36) |
| `lastPresentedFixedTime` | `0` | [L36](core/worker-scene-session.js#L36) |
| `lastPresentedUnscaledTime` | `0` | [L36](core/worker-scene-session.js#L36) |
| `timing` | `null` | [L36](core/worker-scene-session.js#L36) |
| `observedDebtMax` | `0` | [L36](core/worker-scene-session.js#L36) |
| `recoveryLevel` | `0` | [L36](core/worker-scene-session.js#L36) |
| `lastCaptureAt` | `null` | [L36](core/worker-scene-session.js#L36) |
| `buffer` | `null` | [L36](core/worker-scene-session.js#L36) |
| `camera` | `null` | [L36](core/worker-scene-session.js#L36) |
| `lastSubmit` | `null` | [L36](core/worker-scene-session.js#L36) |
| `nextCaptureAt` | `null` | [L36](core/worker-scene-session.js#L36) |
| `pacingFPS` | `null` | [L36](core/worker-scene-session.js#L36) |
| `samples` | `0` | [L36](core/worker-scene-session.js#L36) |
| `polls` | `0` | [L36](core/worker-scene-session.js#L36) |
| `snapshotBytes` | `0` | [L36](core/worker-scene-session.js#L36) |
| `wireSnapshotBytes` | `0` | [L36](core/worker-scene-session.js#L36) |
| `deltaSnapshots` | `0` | [L36](core/worker-scene-session.js#L36) |
| `fullSnapshots` | `0` | [L36](core/worker-scene-session.js#L36) |
| `deltaWorkerBytes` | `0` | [L36](core/worker-scene-session.js#L36) |
| `published` | `0` | [L36](core/worker-scene-session.js#L36) |
| `interpolatedRigs` | `0` | [L36](core/worker-scene-session.js#L36) |
| `interpolatedSamples` | `0` | [L36](core/worker-scene-session.js#L36) |
| `combinedSamples` | `0` | [L36](core/worker-scene-session.js#L36) |
| `submitted` | `0` | [L36](core/worker-scene-session.js#L36) |
| `inputSamples` | `0` | [L36](core/worker-scene-session.js#L36) |
| `rafCallbacks` | `0` | [L36](core/worker-scene-session.js#L36) |
| `pacingSkips` | `0` | [L36](core/worker-scene-session.js#L36) |
| `presentationSkips` | `0` | [L36](core/worker-scene-session.js#L36) |
| `busyCallbacks` | `0` | [L36](core/worker-scene-session.js#L36) |
| `snapshotRoundTripTotalMs` | `0` | [L37](core/worker-scene-session.js#L37) |
| `pollRoundTripTotalMs` | `0` | [L37](core/worker-scene-session.js#L37) |
| `snapshotPackTotalMs` | `0` | [L37](core/worker-scene-session.js#L37) |
| `snapshotReceiveAgeTotalMs` | `0` | [L37](core/worker-scene-session.js#L37) |
| `snapshotApplyTotalMs` | `0` | [L37](core/worker-scene-session.js#L37) |
| `snapshotSubmitAgeTotalMs` | `0` | [L37](core/worker-scene-session.js#L37) |
| `visibility` | `Automatic pause after existing exclusive transition; rechecks visibility and session state.` | [L38](core/worker-scene-session.js#L38) |
| `physicsParallel` | `state.physicsParallel??null` (actualización) | [L127](core/worker-scene-session.js#L127) |
| `closePromise` | `Promise.resolve(this.prefabCleanup).then(()=>this.cancelPrefabLoad()).then(()=>this.waitForGPU()).then(()=>{})` (actualización) | [L267](core/worker-scene-session.js#L267) |
| `physicsAdmission` | `null` (actualización) | [L285](core/worker-scene-session.js#L285) |
| `prefabCleanup` | `Promise.allSettled([this.busy,this.inFlight]).then(()=>this.cancelPrefabLoad())` (actualización) | [L287](core/worker-scene-session.js#L287) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `static async open(engine, scene, {assets,moduleURL,remoteInput=false,interpolatePhysics=false,morph=false,interpolatePoses=false,remoteAudio=false,prefabs=[],deferredPrefabs=[],preparePrefab=null,systems:systemOptions,runtimePolicy=engine.simulationConfig.runtimePolicy}={})` | Abre el objeto. | [L11](core/worker-scene-session.js#L11) |
| `constructor(engine, client, projection, preparePrefab=null, deferredPrefabs=[])` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L33](core/worker-scene-session.js#L33) |
| `async initialize()` | Consultar implementación y consumidores; miembro initialize. | [L44](core/worker-scene-session.js#L44) |
| `clearInput()` | Limpia input. | [L50](core/worker-scene-session.js#L50) |
| `cancelFrame()` | Cancela frame. | [L51](core/worker-scene-session.js#L51) |
| `beginPrefabLoad(id)` | Consultar implementación y consumidores; miembro begin prefab load. | [L52](core/worker-scene-session.js#L52) |
| `async flushPrefabLoad()` | Procesa pendientes de prefab load. | [L58](core/worker-scene-session.js#L58) |
| `finishPrefabLoad({cancelPending=false}={})` | Consultar implementación y consumidores; miembro finish prefab load. | [L72](core/worker-scene-session.js#L72) |
| `async cancelPrefabLoad()` | Cancela prefab load. | [L80](core/worker-scene-session.js#L80) |
| `async capture(live, force=false, opportunity=performance.now())` | Captura el objeto. | [L85](core/worker-scene-session.js#L85) |
| `schedule()` | Consultar implementación y consumidores; miembro schedule. | [L180](core/worker-scene-session.js#L180) |
| `inspectActant(guid)` | live play it runs after the current exchange, never races the transport. | [L203](core/worker-scene-session.js#L203) |
| `async editActant(guid, patch)` | Consultar implementación y consumidores; miembro edit actant. | [L208](core/worker-scene-session.js#L208) |
| `editActants(entries)` | Consultar implementación y consumidores; miembro edit actants. | [L211](core/worker-scene-session.js#L211) |
| `async flushInspection()` | Procesa pendientes de inspection. | [L218](core/worker-scene-session.js#L218) |
| `exclusive(operation)` | Consultar implementación y consumidores; miembro exclusive. | [L225](core/worker-scene-session.js#L225) |
| `resume()` | Reanuda el objeto. | [L230](core/worker-scene-session.js#L230) |
| `async suspendAudio()` | Consultar implementación y consumidores; miembro suspend audio. | [L242](core/worker-scene-session.js#L242) |
| `pause()` | Pausa el objeto. | [L245](core/worker-scene-session.js#L245) |
| `step()` | Consultar implementación y consumidores; miembro step. | [L252](core/worker-scene-session.js#L252) |
| `async waitForGPU()` | Consultar implementación y consumidores; miembro wait for gpu. | [L257](core/worker-scene-session.js#L257) |
| `close()` | Cierra el objeto. | [L263](core/worker-scene-session.js#L263) |
| `abort({gpuIdle=false}={})` | Consultar implementación y consumidores; miembro abort. | [L283](core/worker-scene-session.js#L283) |
| `fault(error)` | Consultar implementación y consumidores; miembro fault. | [L311](core/worker-scene-session.js#L311) |
| `report()` | Devuelve informe de el objeto. | [L312](core/worker-scene-session.js#L312) |


## core/world.js

Identidad, tiempo, protocolo y escena. Los objetos lógicos de gameplay viven en el Worker; no escribir las proyecciones Main.

### Tags

Clase del módulo world.js; Identidad, tiempo, protocolo y escena. Los objetos lógicos de gameplay viven en el Worker; no escribir las proyecciones Main.

- Fuente: [core/world.js:17](core/world.js#L17). Interna a este módulo.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `values` | `new Set()` | [L18](core/world.js#L18) |
| `actant` | `actant` | [L19](core/world.js#L19) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(actant)` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L19](core/world.js#L19) |
| `get size()` | Consultar implementación y consumidores; miembro size. | [L20](core/world.js#L20) |
| `list()` | Consultar implementación y consumidores; miembro list. | [L21](core/world.js#L21) |
| `add(...tags)` | Añade el objeto. | [L22](core/world.js#L22) |
| `remove(...tags)` | Elimina el objeto. | [L23](core/world.js#L23) |
| `clear()` | Limpia el objeto. | [L24](core/world.js#L24) |
| `set(tags)` | Establece el objeto. | [L25](core/world.js#L25) |
| `has(...groups)` | OR between arguments, AND inside an array (PlayCanvas-style). | [L27](core/world.js#L27) |

### Transform

TRS local y matrices derivadas; rotación en radianes, escala por eje; distingue transformación de simulación de presentación.

- Fuente: [core/world.js:29](core/world.js#L29). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `actant` | `actant` | [L31](core/world.js#L31) |
| `position` | `actant.world.originShifts?new Float64Array(3):new Float32Array(3)` | [L32](core/world.js#L32) |
| `rotation` | `new Float32Array(3)` | [L33](core/world.js#L33) |
| `scale` | `new Float32Array([1, 1, 1])` | [L34](core/world.js#L34) |
| `local` | `identity()` | [L35](core/world.js#L35) |
| `world` | `identity()` | [L36](core/world.js#L36) |
| `_version` | `this.simulationVersion = 0` | [L37](core/world.js#L37) |
| `simulationVersion` | `0` | [L37](core/world.js#L37) |
| `dirty` | `true` | [L38](core/world.js#L38) |
| `translationDirty` | `false` | [L38](core/world.js#L38) |
| `matrixOverride` | `out` (actualización) | [L52](core/world.js#L52) |
| `_applyingRate` | `true` (actualización) | [L91](core/world.js#L91) |
| `presentationWorld` | `identity()` (actualización) | [L124](core/world.js#L124) |
| `presentationBaseVersion` | `this.simulationVersion` (actualización) | [L128](core/world.js#L128) |
| `presentationMatrixEpoch` | `this.presentationEpoch` (actualización) | [L129](core/world.js#L129) |
| `presentationVersion` | `++this._version` (actualización) | [L130](core/world.js#L130) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(actant)` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L30](core/world.js#L30) |
| `setLocalMatrix(matrix, offset)` | Establece local matrix. | [L40](core/world.js#L40) |
| `clearLocalMatrix()` | Limpia local matrix. | [L56](core/world.js#L56) |
| `setPosition(x, y, z)` | Establece position. | [L57](core/world.js#L57) |
| `setRotation(x, y, z)` | Establece rotation. | [L66](core/world.js#L66) |
| `setScale(x, y = x, z = x)` | Establece scale. | [L73](core/world.js#L73) |
| `applyRate(kind, x, y, z)` | Local TRS is in parent space, radians and seconds; not a physics command. | [L82](core/world.js#L82) |
| `moveAt(x, y, z)` | Consultar implementación y consumidores; miembro move at. | [L100](core/world.js#L100) |
| `rotateAt(x, y, z)` | Consultar implementación y consumidores; miembro rotate at. | [L101](core/world.js#L101) |
| `scaleAt(x, y, z)` | Consultar implementación y consumidores; miembro scale at. | [L102](core/world.js#L102) |
| `notifyChange()` | Consultar implementación y consumidores; miembro notify change. | [L103](core/world.js#L103) |
| `markDirty(translationOnly=false)` | Marca dirty. | [L107](core/world.js#L107) |
| `get presenting()` | Consultar implementación y consumidores; miembro presenting. | [L118](core/world.js#L118) |
| `get version()` | Consultar implementación y consumidores; miembro version. | [L119](core/world.js#L119) |
| `update()` | Actualiza el objeto. | [L120](core/world.js#L120) |
| `updateSimulation()` | Actualiza simulation. | [L134](core/world.js#L134) |

### Actant

Entidad del ECS con GUID persistente, jerarquía, Transform y componentes. En scripts se opera sobre la entidad autoritativa.

- Fuente: [core/world.js:153](core/world.js#L153). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `world` | `world` | [L155](core/world.js#L155) |
| `id` | `id` | [L156](core/world.js#L156) |
| `name` | `name` | [L158](core/world.js#L158) |
| `parent` | `null` | [L159](core/world.js#L159) |
| `children` | `new Set()` | [L160](core/world.js#L160) |
| `components` | `new Map()` | [L161](core/world.js#L161) |
| `enabled` | `true` | [L162](core/world.js#L162) |
| `destroyed` | `false` | [L163](core/world.js#L163) |
| `transform` | `new Transform(this)` | [L164](core/world.js#L164) |
| `_tags` | `new Tags(this)` (actualización) | [L166](core/world.js#L166) |
| `_destroyCallbacks` | `new Set()` (actualización) | [L249](core/world.js#L249) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(world, id, name, guid)` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L154](core/world.js#L154) |
| `get tags()` | Consultar implementación y consumidores; miembro tags. | [L166](core/world.js#L166) |
| `findByTag(...groups)` | Subtree query: does not include detached asset templates elsewhere in World. | [L168](core/world.js#L168) |
| `get active()` | Consultar implementación y consumidores; miembro active. | [L173](core/world.js#L173) |
| `setEnabled(v)` | Establece enabled. | [L179](core/world.js#L179) |
| `addChild(child, before = null)` | Añade child. | [L184](core/world.js#L184) |
| `addComponent(type, data = {})` | Añade component. | [L209](core/world.js#L209) |
| `getComponent(type)` | Consulta component. | [L220](core/world.js#L220) |
| `updateComponent(type, patch)` | Actualiza component. | [L223](core/world.js#L223) |
| `setComponentEnabled(type, enabled)` | Establece component enabled. | [L235](core/world.js#L235) |
| `removeComponent(type)` | Elimina component. | [L238](core/world.js#L238) |
| `onDestroy(callback)` | Consultar implementación y consumidores; miembro on destroy. | [L246](core/world.js#L246) |
| `destroy()` | Destruye el objeto. | [L251](core/world.js#L251) |

### World

Registro de Actantes, jerarquía, consultas y origen. No crear un World paralelo para ejecutar un juego.

- Fuente: [core/world.js:276](core/world.js#L276). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `issuedGuids` | `new Set()` | [L279](core/world.js#L279) |
| `actants` | `new Map()` | [L280](core/world.js#L280) |
| `guids` | `new Map()` | [L281](core/world.js#L281) |
| `components` | `new Map()` | [L282](core/world.js#L282) |
| `nextId` | `1` | [L283](core/world.js#L283) |
| `origin` | `Object.freeze([0,0,0])` | [L284](core/world.js#L284) |
| `originShifts` | `0` | [L285](core/world.js#L285) |
| `revision` | `0` | [L286](core/world.js#L286) |
| `componentDataRevision` | `0` | [L287](core/world.js#L287) |
| `touchRevision` | `0` | [L288](core/world.js#L288) |
| `root` | `this.createActant('World', false)` | [L289](core/world.js#L289) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor({retireGuids=false}={})` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L278](core/world.js#L278) |
| `toLocal(p)` | Global coordinates are Number precision. Scene transforms remain local f32. | [L292](core/world.js#L292) |
| `toGlobal(p)` | Consultar implementación y consumidores; miembro to global. | [L293](core/world.js#L293) |
| `rebaseOrigin(x, z)` | Consultar implementación y consumidores; miembro rebase origin. | [L294](core/world.js#L294) |
| `createActant(name = 'Actant', attach = true, identity = null)` | Crea actant. | [L314](core/world.js#L314) |
| `register(type, c)` | Consultar implementación y consumidores; miembro register. | [L332](core/world.js#L332) |
| `unregister(type, c)` | Consultar implementación y consumidores; miembro unregister. | [L338](core/world.js#L338) |
| `findByTag(...groups)` | Busca by tag. | [L342](core/world.js#L342) |
| `query(type)` | Consultar implementación y consumidores; miembro query. | [L343](core/world.js#L343) |
| `touch()` | Consultar implementación y consumidores; miembro touch. | [L348](core/world.js#L348) |


## engine.js

Entrada pública y coordinación.

### xactoraengine

Punto de entrada del motor. Inicializa GPU, servicios de recursos y la única sesión Worker. `world` en Main es una proyección/almacén de recursos; no es la autoridad de gameplay.

- Fuente: [engine.js:43](engine.js#L43). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `disposed` | `false` | [L48](engine.js#L48) |
| `_initializing` | `true` (actualización) | [L57](engine.js#L57) |
| `_disposePromise` | `Promise.resolve()` (actualización) | [L75](engine.js#L75) |
| `bakeMethod` | `options.bakeMethod??'normal'` (actualización) | [L84](engine.js#L84) |
| `bakeQuality` | `options.bakeQuality??'balanced'` (actualización) | [L85](engine.js#L85) |
| `frameDiagnostics` | `options.frameDiagnostics===true?new FrameDiagnostics():null` (actualización) | [L88](engine.js#L88) |
| `world` | `new World()` (actualización) | [L90](engine.js#L90) |
| `root` | `this.world.root` (actualización) | [L91](engine.js#L91) |
| `scriptHz` | `options.scriptHz` (actualización) | [L92](engine.js#L92) |
| `presentationFPS` | `config.fps` (actualización) | [L93](engine.js#L93) |
| `simulationConfig` | `Object.freeze(simulationConfig)` (actualización) | [L95](engine.js#L95) |
| `adapter` | `adapter` (actualización) | [L96](engine.js#L96) |
| `device` | `device` (actualización) | [L97](engine.js#L97) |
| `renderer` | `new Renderer(device, canvas, this.world, options.stableVisibility, options.memoryHint)` (actualización) | [L98](engine.js#L98) |
| `quality` | `new AdaptiveQuality(this.renderer)` (actualización) | [L100](engine.js#L100) |
| `presentationPhysics` | `new Physics(this.world)` (actualización) | [L102](engine.js#L102) |
| `visualStreaming` | `new VisualStreaming(this.renderer,this.world)` (actualización) | [L104](engine.js#L104) |
| `staticStreaming` | `new StaticAssetStreaming(this.renderer,this.world,this.visualStreaming)` (actualización) | [L105](engine.js#L105) |
| `audio` | `new AudioSystem(this.world,this.renderer.resourcePolicy)` (actualización) | [L107](engine.js#L107) |
| `onError` | `console.error` (actualización) | [L108](engine.js#L108) |
| `frameSystems` | `new Set()` (actualización) | [L109](engine.js#L109) |
| `unscaledSystems` | `new Set()` (actualización) | [L110](engine.js#L110) |
| `frameCount` | `0` (actualización) | [L111](engine.js#L111) |
| `_gpuInFlight` | `0` (actualización) | [L112](engine.js#L112) |
| `_gpuSkipped` | `0` (actualización) | [L112](engine.js#L112) |
| `_gpuPeak` | `0` (actualización) | [L112](engine.js#L112) |
| `_gpuSubmitted` | `0` (actualización) | [L113](engine.js#L113) |
| `_gpuCompleted` | `0` (actualización) | [L113](engine.js#L113) |
| `_gpuFenceTotalMs` | `0` (actualización) | [L113](engine.js#L113) |
| `_gpuFenceMaxMs` | `0` (actualización) | [L113](engine.js#L113) |
| `_cpuRecoverySkips` | `0` (actualización) | [L113](engine.js#L113) |
| `frameTimeMs` | `null` (actualización) | [L115](engine.js#L115) |
| `cpuGameMs` | `null` (actualización) | [L115](engine.js#L115) |
| `_activeGLBImports` | `new Set()` (actualización) | [L116](engine.js#L116) |
| `lastGLBImport` | `null` (actualización) | [L116](engine.js#L116) |
| `deviceLoss` | `null` (actualización) | [L117](engine.js#L117) |
| `_gpuError` | `event=>{ if(this.disposed\|\|this.deviceLoss)return; this.stop(); this.onError(event.error); }` (actualización) | [L118](engine.js#L118) |
| `_input` | `new Input(this.renderer.canvas)` (actualización) | [L147](engine.js#L147) |
| `_bakeMethod` | `value` (actualización) | [L150](engine.js#L150) |
| `_bakeQuality` | `value` (actualización) | [L152](engine.js#L152) |
| `_workerSceneOpening` | `{cancelled:false}` (actualización) | [L202](engine.js#L202) |
| `_workerScene` | `session` (actualización) | [L206](engine.js#L206) |
| `_staticFirst` | `!this._staticFirst` (actualización) | [L214](engine.js#L214) |
| `_gpuLimit` | `limit` (actualización) | [L233](engine.js#L233) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `static async create(canvas, options = {})` | Crea el objeto. | [L44](engine.js#L44) |
| `constructor(canvas, gpu, options = {})` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L47](engine.js#L47) |
| `async init(canvas, options = {})` | Consultar implementación y consumidores; miembro init. | [L54](engine.js#L54) |
| `_configure(canvas, { adapter, device }, options)` | Configura el objeto. | [L83](engine.js#L83) |
| `get input()` | Consultar implementación y consumidores; miembro input. | [L143](engine.js#L143) |
| `get bakeMethod()` | Consultar implementación y consumidores; miembro bake method. | [L149](engine.js#L149) |
| `set bakeMethod(value)` | Consultar implementación y consumidores; miembro bake method. | [L150](engine.js#L150) |
| `get bakeQuality()` | Consultar implementación y consumidores; miembro bake quality. | [L151](engine.js#L151) |
| `set bakeQuality(value)` | Consultar implementación y consumidores; miembro bake quality. | [L152](engine.js#L152) |
| `setDirectBake(config)` | Establece direct bake. | [L153](engine.js#L153) |
| `setEnvironmentProbes(probes, options)` | Establece environment probes. | [L154](engine.js#L154) |
| `inspectEnvironmentProbes()` | Inspecciona environment probes. | [L155](engine.js#L155) |
| `inspectBakingLights()` | Inspecciona baking lights. | [L156](engine.js#L156) |
| `inspectBakeCoverage(options)` | Inspecciona bake coverage. | [L157](engine.js#L157) |
| `captureBakeDependencies(options)` | Captura bake dependencies. | [L158](engine.js#L158) |
| `validateBakeDependencies(snapshot)` | Valida bake dependencies. | [L159](engine.js#L159) |
| `get bakingLights()` | Consultar implementación y consumidores; miembro baking lights. | [L160](engine.js#L160) |
| `set bakingLights(mode)` | Consultar implementación y consumidores; miembro baking lights. | [L161](engine.js#L161) |
| `createActant(name)` | Internal asset template creation only. Public scene mutations use Worker commands. | [L163](engine.js#L163) |
| `get origin()` | Consultar implementación y consumidores; miembro origin. | [L166](engine.js#L166) |
| `toLocal(p)` | Consultar implementación y consumidores; miembro to local. | [L167](engine.js#L167) |
| `toGlobal(p)` | Consultar implementación y consumidores; miembro to global. | [L168](engine.js#L168) |
| `get camera()` | Consultar implementación y consumidores; miembro camera. | [L169](engine.js#L169) |
| `get running()` | Consultar implementación y consumidores; miembro running. | [L170](engine.js#L170) |
| `get weather()` | Consultar implementación y consumidores; miembro weather. | [L171](engine.js#L171) |
| `get wind()` | Consultar implementación y consumidores; miembro wind. | [L172](engine.js#L172) |
| `loadGLB(input, options={})` | Assets are inactive recipes; only the Worker can admit an authored scene. | [L174](engine.js#L174) |
| `setQuality(profile='auto')` | One public profile; existing subsystem controls remain optional advanced overrides. | [L176](engine.js#L176) |
| `setFPS(fps)` | Establece fps. | [L190](engine.js#L190) |
| `get time()` | Consultar implementación y consumidores; miembro time. | [L193](engine.js#L193) |
| `setTimeScale(scale)` | Establece time scale. | [L194](engine.js#L194) |
| `async openScene(scene, options={})` | One authored scene session for every consumer. | [L199](engine.js#L199) |
| `updateStreaming(camera=this.camera)` | commit. Alternate first choice to prevent starvation, even on failure. | [L211](engine.js#L211) |
| `start({singleFrame=false}={})` | A single simulation owner, regardless of the systems enabled. | [L220](engine.js#L220) |
| `pause()` | Pausa el objeto. | [L227](engine.js#L227) |
| `async closeScene()` | Cierra scene. | [L228](engine.js#L228) |
| `setFrameQueueLimit(limit)` | submissions; direct renderer/preview submissions retain their contracts. | [L231](engine.js#L231) |
| `canSubmitFrame()` | Comprueba si admite submit frame. | [L235](engine.js#L235) |
| `framePipelineReport()` | Consultar implementación y consumidores; miembro frame pipeline report. | [L240](engine.js#L240) |
| `trackFrameSubmission()` | Consultar implementación y consumidores; miembro track frame submission. | [L244](engine.js#L244) |
| `stop()` | Terminal interruption only; pause/closeScene are the normal lifecycle APIs. | [L261](engine.js#L261) |
| `memoryReport()` | Consultar implementación y consumidores; miembro memory report. | [L268](engine.js#L268) |
| `audit()` | Consultar implementación y consumidores; miembro audit. | [L288](engine.js#L288) |
| `dispose()` | Finaliza y libera recursos de el objeto. | [L291](engine.js#L291) |


## gpu/profiler.js

Recursos GPU, presupuestos y compresión; sólo Main. Retirar mediante propietarios y fences.

### GPUProfiler

Clase del módulo profiler.js; Recursos GPU, presupuestos y compresión; sólo Main. Retirar mediante propietarios y fences.

- Fuente: [gpu/profiler.js:14](gpu/profiler.js#L14). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `device` | `device` | [L15](gpu/profiler.js#L15) |
| `resources` | `resources` | [L15](gpu/profiler.js#L15) |
| `supported` | `device.features?.has('timestamp-query')??false` | [L15](gpu/profiler.js#L15) |
| `interval` | `0` | [L15](gpu/profiler.js#L15) |
| `last` | `-Infinity` | [L15](gpu/profiler.js#L15) |
| `pending` | `false` | [L15](gpu/profiler.js#L15) |
| `sample` | `null` | [L15](gpu/profiler.js#L15) |
| `maxPasses` | `128` | [L15](gpu/profiler.js#L15) |
| `query` | `this.device.createQuerySet({type:'timestamp',count:this.maxPasses*2})` (actualización) | [L18](gpu/profiler.js#L18) |
| `resolve` | `this.resources.buffer('profiler resolve',this.maxPasses*16,u.QUERY_RESOLVE\|u.COPY_SRC)` (actualización) | [L18](gpu/profiler.js#L18) |
| `read` | `this.resources.buffer('profiler readback',this.maxPasses*16,u.COPY_DST\|u.MAP_READ)` (actualización) | [L18](gpu/profiler.js#L18) |
| `completion` | `this.read.mapAsync(GPUMapMode.READ).then(()=>{const ticks=new BigUint64Array(this.read.getMappedRange(0,s.labels.length*16));const result=summarizeTimestamps(ticks,s.labels);t…` (actualización) | [L28](gpu/profiler.js#L28) |
| `error` | `null` (actualización) | [L28](gpu/profiler.js#L28) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(device, resources)` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L15](gpu/profiler.js#L15) |
| `begin(encoder, frame, now)` | Consultar implementación y consumidores; miembro begin. | [L16](gpu/profiler.js#L16) |
| `encode(encoder, s)` | Consultar implementación y consumidores; miembro encode. | [L26](gpu/profiler.js#L26) |
| `submitted(s)` | Consultar implementación y consumidores; miembro submitted. | [L27](gpu/profiler.js#L27) |
| `dispose()` | Finaliza y libera recursos de el objeto. | [L30](gpu/profiler.js#L30) |

### CPUFrameProfiler

Clase del módulo profiler.js; Recursos GPU, presupuestos y compresión; sólo Main. Retirar mediante propietarios y fences.

- Fuente: [gpu/profiler.js:44](gpu/profiler.js#L44). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `capacity` | `capacity` | [L45](gpu/profiler.js#L45) |
| `enabled` | `false` | [L45](gpu/profiler.js#L45) |
| `rows` | `new Float64Array(this.capacity*CPU_STRIDE)` (actualización) | [L46](gpu/profiler.js#L46) |
| `stages` | `new Float64Array(CPU_STAGES.length)` (actualización) | [L46](gpu/profiler.js#L46) |
| `gameStages` | `new Float64Array(GAME_STAGES.length)` (actualización) | [L46](gpu/profiler.js#L46) |
| `length` | `0` (actualización) | [L47](gpu/profiler.js#L47) |
| `cursor` | `0` (actualización) | [L47](gpu/profiler.js#L47) |
| `frame` | `-1` (actualización) | [L47](gpu/profiler.js#L47) |
| `stage` | `0` (actualización) | [L47](gpu/profiler.js#L47) |
| `last` | `0` (actualización) | [L47](gpu/profiler.js#L47) |
| `started` | `0` (actualización) | [L47](gpu/profiler.js#L47) |
| `previousFrame` | `-1` (actualización) | [L47](gpu/profiler.js#L47) |
| `gameMeasured` | `false` (actualización) | [L49](gpu/profiler.js#L49) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(capacity=1200)` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L45](gpu/profiler.js#L45) |
| `configure(enabled=true)` | Configura el objeto. | [L46](gpu/profiler.js#L46) |
| `reset()` | Reinicia el objeto. | [L47](gpu/profiler.js#L47) |
| `clearGame()` | Accumulate fixed steps even when the presentation cap skips a callback. | [L49](gpu/profiler.js#L49) |
| `gameMark(name, start, now=performance.now())` | Consultar implementación y consumidores; miembro game mark. | [L50](gpu/profiler.js#L50) |
| `begin(frame, now)` | Consultar implementación y consumidores; miembro begin. | [L54](gpu/profiler.js#L54) |
| `mark(now=performance.now())` | Marca el objeto. | [L55](gpu/profiler.js#L55) |
| `record(frame, frameIntervalMs, gameMs, stats, batches, timing, fps)` | Consultar implementación y consumidores; miembro record. | [L56](gpu/profiler.js#L56) |
| `report()` | Devuelve informe de el objeto. | [L67](gpu/profiler.js#L67) |


## gpu/resource-policy.js

Recursos GPU, presupuestos y compresión; sólo Main. Retirar mediante propietarios y fences.

### ResourcePolicy

Clase del módulo resource-policy.js; Recursos GPU, presupuestos y compresión; sólo Main. Retirar mediante propietarios y fences.

- Fuente: [gpu/resource-policy.js:32](gpu/resource-policy.js#L32). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `resources` | `resources` | [L33](gpu/resource-policy.js#L33) |
| `memoryHint` | `memoryHint??null` | [L33](gpu/resource-policy.js#L33) |
| `plan` | `resourcePlan('auto',this.memoryHint)` | [L33](gpu/resource-policy.js#L33) |
| `pendingLODBytes` | `0` | [L33](gpu/resource-policy.js#L33) |
| `pendingImportBytes` | `0` | [L33](gpu/resource-policy.js#L33) |
| `pendingDecodedBytes` | `0` | [L33](gpu/resource-policy.js#L33) |
| `deniedLOD` | `0` | [L33](gpu/resource-policy.js#L33) |
| `textureWarning` | `null` | [L33](gpu/resource-policy.js#L33) |
| `physicsControl` | `control` (actualización) | [L53](gpu/resource-policy.js#L53) |
| `physicsCores` | `cores` (actualización) | [L53](gpu/resource-policy.js#L53) |
| `physicsAdmissionInputs` | `null` (actualización) | [L53](gpu/resource-policy.js#L53) |
| `physicsResourceWorkers` | `resourceWorkers` (actualización) | [L58](gpu/resource-policy.js#L58) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(resources, memoryHint=globalThis.navigator?.deviceMemory)` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L33](gpu/resource-policy.js#L33) |
| `configure(profile)` | Configura el objeto. | [L34](gpu/resource-policy.js#L34) |
| `streamingSourceBudget(other=0)` | Consultar implementación y consumidores; miembro streaming source budget. | [L35](gpu/resource-policy.js#L35) |
| `audioVoiceBudget()` | Independent budgets for encoded sources and explicitly accounted decoded arrays. | [L37](gpu/resource-policy.js#L37) |
| `decodedImportBudget()` | Consultar implementación y consumidores; miembro decoded import budget. | [L38](gpu/resource-policy.js#L38) |
| `adjustImportBytes(delta, decoded=false)` | Consultar implementación y consumidores; miembro adjust import bytes. | [L39](gpu/resource-policy.js#L39) |
| `openPhysicsAdmission(cores, resourceWorkers=0)` | requirement: lack of isolation or memory hints keeps the serial solver. | [L49](gpu/resource-policy.js#L49) |
| `refreshPhysicsAdmission(resourceWorkers=this.physicsResourceWorkers??0)` | Consultar implementación y consumidores; miembro refresh physics admission. | [L56](gpu/resource-policy.js#L56) |
| `closePhysicsAdmission(control)` | Cierra physics admission. | [L66](gpu/resource-policy.js#L66) |
| `streamingCacheTTL()` | Cold pages consume the existing streaming allowance, never an extra budget. | [L69](gpu/resource-policy.js#L69) |
| `streamingCacheBudget()` | Consultar implementación y consumidores; miembro streaming cache budget. | [L70](gpu/resource-policy.js#L70) |
| `streamingBudget(own, other=0)` | Consultar implementación y consumidores; miembro streaming budget. | [L71](gpu/resource-policy.js#L71) |
| `availableLOD()` | Consultar implementación y consumidores; miembro available lod. | [L72](gpu/resource-policy.js#L72) |
| `reserveLOD(estimate, requested=Infinity)` | Consultar implementación y consumidores; miembro reserve lod. | [L73](gpu/resource-policy.js#L73) |
| `report()` | Devuelve informe de el objeto. | [L74](gpu/resource-policy.js#L74) |


## gpu/resources.js

Recursos GPU, presupuestos y compresión; sólo Main. Retirar mediante propietarios y fences.

### Resources

Clase del módulo resources.js; Recursos GPU, presupuestos y compresión; sólo Main. Retirar mediante propietarios y fences.

- Fuente: [gpu/resources.js:15](gpu/resources.js#L15). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `retirementBatch` | `undefined` | [L16](gpu/resources.js#L16) |
| `retirements` | `new Set()` | [L17](gpu/resources.js#L17) |
| `device` | `device` | [L19](gpu/resources.js#L19) |
| `live` | `new Map()` | [L20](gpu/resources.js#L20) |
| `bytes` | `0` | [L21](gpu/resources.js#L21) |
| `peak` | `0` | [L22](gpu/resources.js#L22) |
| `optionalLODBytes` | `0` | [L23](gpu/resources.js#L23) |
| `retiringBytes` | `0` | [L24](gpu/resources.js#L24) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(device)` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L18](gpu/resources.js#L18) |
| `track(resource, bytes, label)` | Consultar implementación y consumidores; miembro track. | [L26](gpu/resources.js#L26) |
| `buffer(label, size, usage, data)` | Consultar implementación y consumidores; miembro buffer. | [L32](gpu/resources.js#L32) |
| `async writeBufferAsync(buffer, baseOffset, data, work, stage='bufferUpload', band=(work.geometryUploadBand??={bytes:256*1024,fast:0}))` | Escribe buffer async. | [L47](gpu/resources.js#L47) |
| `async allocateBufferAsync(label, size, usage, work, stage='bufferUpload')` | Consultar implementación y consumidores; miembro allocate buffer async. | [L72](gpu/resources.js#L72) |
| `async bufferAsync(label, data, usage, work, stage='bufferUpload')` | Consultar implementación y consumidores; miembro buffer async. | [L79](gpu/resources.js#L79) |
| `texture(label, descriptor, estimatedBytes)` | Consultar implementación y consumidores; miembro texture. | [L85](gpu/resources.js#L85) |
| `markOptionalLOD(resource)` | Marca optional lod. | [L88](gpu/resources.js#L88) |
| `release(resource)` | Libera o programa retiro de el objeto. | [L93](gpu/resources.js#L93) |
| `destroyTracked(resource, info)` | Destruye tracked. | [L102](gpu/resources.js#L102) |
| `deferReleases(work, onError)` | per retirement batch, not one fence per resource or ordinary frame. | [L112](gpu/resources.js#L112) |
| `releaseAfterQueue(resource, onError)` | Libera o programa retiro de after queue. | [L129](gpu/resources.js#L129) |
| `async waitForRetirements()` | Consultar implementación y consumidores; miembro wait for retirements. | [L133](gpu/resources.js#L133) |
| `inventory(grouped=true)` | Consultar implementación y consumidores; miembro inventory. | [L134](gpu/resources.js#L134) |
| `report()` | Devuelve informe de el objeto. | [L150](gpu/resources.js#L150) |
| `dispose()` | Finaliza y libera recursos de el objeto. | [L153](gpu/resources.js#L153) |


## gpu/textures.js

Recursos GPU, presupuestos y compresión; sólo Main. Retirar mediante propietarios y fences.

### TextureManager

Stable handles permit physical mip replacement without breaking material references.

- Fuente: [gpu/textures.js:311](gpu/textures.js#L311). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `device` | `device` | [L313](gpu/textures.js#L313) |
| `resources` | `resources` | [L314](gpu/textures.js#L314) |
| `onChange` | `onChange` | [L315](gpu/textures.js#L315) |
| `handles` | `new Set()` | [L316](gpu/textures.js#L316) |
| `cache` | `new Map()` | [L317](gpu/textures.js#L317) |
| `rgbaCache` | `new Map()` | [L318](gpu/textures.js#L318) |
| `budgetBytes` | `128*1048576` | [L319](gpu/textures.js#L319) |
| `basis` | `null` | [L320](gpu/textures.js#L320) |
| `jobs` | `null` | [L321](gpu/textures.js#L321) |
| `closed` | `false` | [L322](gpu/textures.js#L322) |
| `streamingChanges` | `0` | [L323](gpu/textures.js#L323) |
| `streamingError` | `null` | [L324](gpu/textures.js#L324) |
| `compactSources` | `false` | [L325](gpu/textures.js#L325) |
| `uploadedBytes` | `0` | [L326](gpu/textures.js#L326) |
| `copiedBytes` | `0` | [L327](gpu/textures.js#L327) |
| `copySubmissions` | `0` | [L328](gpu/textures.js#L328) |
| `backingJob` | `null` | [L329](gpu/textures.js#L329) |
| `archivedBytes` | `0` | [L330](gpu/textures.js#L330) |
| `restoredBytes` | `0` | [L331](gpu/textures.js#L331) |
| `autoBackingEnabled` | `false` | [L332](gpu/textures.js#L332) |
| `backingStableSince` | `null` | [L333](gpu/textures.js#L333) |
| `backingLastTick` | `null` | [L334](gpu/textures.js#L334) |
| `backingDemand` | `null` | [L335](gpu/textures.js#L335) |
| `backingRejected` | `new WeakSet()` | [L336](gpu/textures.js#L336) |
| `autoBackingJobs` | `0` | [L337](gpu/textures.js#L337) |
| `backingError` | `null` | [L338](gpu/textures.js#L338) |
| `encodedJob` | `null` | [L339](gpu/textures.js#L339) |
| `mipPipelines` | `new Map()` | [L340](gpu/textures.js#L340) |
| `encodedUploads` | `0` | [L341](gpu/textures.js#L341) |
| `encodedRestores` | `0` | [L342](gpu/textures.js#L342) |
| `encodedPeakStagingBytes` | `0` | [L343](gpu/textures.js#L343) |
| `bc7Pipelines` | `new Map()` | [L344](gpu/textures.js#L344) |
| `diskReadBytes` | `0` | [L345](gpu/textures.js#L345) |
| `diskReadCalls` | `0` | [L346](gpu/textures.js#L346) |
| `diskPendingBytes` | `0` | [L347](gpu/textures.js#L347) |
| `diskPeakPendingBytes` | `0` | [L348](gpu/textures.js#L348) |
| `encodedEngine` | `work.engine` (actualización) | [L492](gpu/textures.js#L492) |
| `bc7Module` | `module` (actualización) | [L503](gpu/textures.js#L503) |
| `diskEngine` | `work.engine` (actualización) | [L598](gpu/textures.js#L598) |
| `mipModule` | `null` (actualización) | [L948](gpu/textures.js#L948) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(device, resources, onChange=()=>{})` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L312](gpu/textures.js#L312) |
| `get encodedPressure()` | Consultar implementación y consumidores; miembro encoded pressure. | [L350](gpu/textures.js#L350) |
| `get bytes()` | Consultar implementación y consumidores; miembro bytes. | [L351](gpu/textures.js#L351) |
| `report(detailed=true)` | Devuelve informe de el objeto. | [L352](gpu/textures.js#L352) |
| `rgba(w, h, data, options={})` | rgbaMipChain owns its arrays, including a defensive copy of the input. | [L421](gpu/textures.js#L421) |
| `async rgbaAsync(w, h, data, options={}, work)` | Consultar implementación y consumidores; miembro rgba async. | [L422](gpu/textures.js#L422) |
| `supportsNativeMips()` | Consultar implementación y consumidores; miembro supports native mips. | [L467](gpu/textures.js#L467) |
| `async encodedWork(work, fn)` | One decode/upload at a time per device; the import caller retains its input reservation. | [L471](gpu/textures.js#L471) |
| `async encodedAsync(width, height, bytes, mime, decode, options, work)` | Consultar implementación y consumidores; miembro encoded async. | [L477](gpu/textures.js#L477) |
| `async bc7Pipeline(colorSpace)` | Consultar implementación y consumidores; miembro bc7 pipeline. | [L495](gpu/textures.js#L495) |
| `supportsBC7(width, height)` | retain native RGBA dimensions, or explicitly fail admission. | [L513](gpu/textures.js#L513) |
| `async readDiskRange(source, range, work, consume, scratch=null)` | Lee disk range. | [L514](gpu/textures.js#L514) |
| `async equalDisk(source, prepared, work)` | Consultar implementación y consumidores; miembro equal disk. | [L528](gpu/textures.js#L528) |
| `async uploadDisk(h, m, work)` | Consultar implementación y consumidores; miembro upload disk. | [L533](gpu/textures.js#L533) |
| `async createDisk(source, options, key, work, prepared=null)` | Crea disk. | [L582](gpu/textures.js#L582) |
| `async flushBC7Raster(work, band)` | Procesa pendientes de bc7 raster. | [L600](gpu/textures.js#L600) |
| `async uploadBC7Raster(staging, data, width, height, work, yOffset=0, band={bytes:LOW_END_RGBA_BAND_BYTES,fast:0}, {deferFence=false}={})` | Consultar implementación y consumidores; miembro upload bc7 raster. | [L605](gpu/textures.js#L605) |
| `async writeBC7Band(writer, data, work, band, position=null)` | write start backs off future calls, without changing encoder bands or KTX offsets. | [L629](gpu/textures.js#L629) |
| `async uploadBC7ResidentBand(prepared, level, mip, offset, data, work, policy)` | Consultar implementación y consumidores; miembro upload bc7 resident band. | [L644](gpu/textures.js#L644) |
| `async prepareBC7Raster(staging, width, height, bytes, mime, decode, decodedBytes, reserved, work)` | Prepara bc7 raster. | [L656](gpu/textures.js#L656) |
| `async compressedRasterAsync(width, height, bytes, mime, decode, options, work)` | Consultar implementación y consumidores; miembro compressed raster async. | [L670](gpu/textures.js#L670) |
| `async compressBC7BaseRegions(staging, width, height, stripeRows, bytes, mime, decode, format, normal, mip1, work, consume, policy)` | Consultar implementación y consumidores; miembro compress bc7 base regions. | [L879](gpu/textures.js#L879) |
| `async generateBC7Mips(staging, levels, format, normal, work)` | Consultar implementación y consumidores; miembro generate bc7 mips. | [L924](gpu/textures.js#L924) |
| `async submitBC7Mip(work, format, normal, action)` | Consultar implementación y consumidores; miembro submit bc7 mip. | [L945](gpu/textures.js#L945) |
| `mipPipeline(format, normal)` | Consultar implementación y consumidores; miembro mip pipeline. | [L950](gpu/textures.js#L950) |
| `generateMips(encoder, texture, count, format, normal, first=1)` | Consultar implementación y consumidores; miembro generate mips. | [L964](gpu/textures.js#L964) |
| `generateMip(encoder, source, destination, format, normal, i)` | Consultar implementación y consumidores; miembro generate mip. | [L971](gpu/textures.js#L971) |
| `async prepareEncoded(h, requested, work, restore)` | Very large monolithic images must wait for paged sources; never silently resize. | [L979](gpu/textures.js#L979) |
| `rememberRGBA(h, recipe)` | Consultar implementación y consumidores; miembro remember rgba. | [L1022](gpu/textures.js#L1022) |
| `async enableBasis(path='/vendor/basis/')` | Consultar implementación y consumidores; miembro enable basis. | [L1026](gpu/textures.js#L1026) |
| `async ktx2(input, options={})` | Consultar implementación y consumidores; miembro ktx2. | [L1043](gpu/textures.js#L1043) |
| `validBase(f, l)` | Consultar implementación y consumidores; miembro valid base. | [L1057](gpu/textures.js#L1057) |
| `sizeAt(h, m)` | Consultar implementación y consumidores; miembro size at. | [L1058](gpu/textures.js#L1058) |
| `choose(h, requested, available, allowDownscale=false)` | Consultar implementación y consumidores; miembro choose. | [L1059](gpu/textures.js#L1059) |
| `create(source, options={})` | Crea el objeto. | [L1063](gpu/textures.js#L1063) |
| `_create(source, {baseMip=0,pinned=false,owner=null}={}, preparedKey, owned=false, work=null, stage=null)` | Crea el objeto. | [L1064](gpu/textures.js#L1064) |
| `publishCreated(h, key)` | Consultar implementación y consumidores; miembro publish created. | [L1082](gpu/textures.js#L1082) |
| `replace(h, m, staged=false)` | Consultar implementación y consumidores; miembro replace. | [L1086](gpu/textures.js#L1086) |
| `async archiveSource(h)` | Native asynchronous streams, one bounded operation per manager. No GPU readback. | [L1122](gpu/textures.js#L1122) |
| `async restoreSource(h)` | Consultar implementación y consumidores; miembro restore source. | [L1123](gpu/textures.js#L1123) |
| `async changeBacking(h, archive, {first=0,last=Infinity,guard=()=>true}={})` | Consultar implementación y consumidores; miembro change backing. | [L1124](gpu/textures.js#L1124) |
| `async setMipAsync(h, m)` | Establece mip async. | [L1157](gpu/textures.js#L1157) |
| `updateStreaming(demand, now)` | Manual base mip remains the finest permitted level. Change one handle per call. | [L1178](gpu/textures.js#L1178) |
| `archiveIdleMip()` | Consultar implementación y consumidores; miembro archive idle mip. | [L1222](gpu/textures.js#L1222) |
| `setMip(h, m)` | Establece mip. | [L1243](gpu/textures.js#L1243) |
| `setBudget(bytes, {allowDownscale=false}={})` | Establece budget. | [L1251](gpu/textures.js#L1251) |
| `releaseOwner(owner, isUsed=()=>false)` | A GLB asset (not each clone) owns its textures until its last instance dies. | [L1274](gpu/textures.js#L1274) |
| `release(h)` | Libera o programa retiro de el objeto. | [L1275](gpu/textures.js#L1275) |
| `dispose()` | Finaliza y libera recursos de el objeto. | [L1293](gpu/textures.js#L1293) |


## physics/angular.js

Física de paso fijo y consultas; usar el estado autoritativo, no la proyección.

### SphereAngular

Clase del módulo angular.js; Física de paso fijo y consultas; usar el estado autoritativo, no la proyección.

- Fuente: [physics/angular.js:7](physics/angular.js#L7). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `states` | `new WeakMap()` | [L8](physics/angular.js#L8) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor()` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L8](physics/angular.js#L8) |
| `state(rb, radius)` | Consultar implementación y consumidores; miembro state. | [L9](physics/angular.js#L9) |
| `apply(rb, radius, value, impulse)` | Aplica el objeto. | [L10](physics/angular.js#L10) |
| `advance(rb, s, delta, maxAngle=Infinity)` | Consultar implementación y consumidores; miembro advance. | [L11](physics/angular.js#L11) |
| `rotate(rb, radius, delta)` | Consultar implementación y consumidores; miembro rotate. | [L14](physics/angular.js#L14) |
| `step(rb, radius, dt)` | Consultar implementación y consumidores; miembro step. | [L15](physics/angular.js#L15) |


## physics/dynamic-solver.js

Física de paso fijo y consultas; usar el estado autoritativo, no la proyección.

### DynamicSolver

Clase del módulo dynamic-solver.js; Física de paso fijo y consultas; usar el estado autoritativo, no la proyección.

- Fuente: [physics/dynamic-solver.js:30](physics/dynamic-solver.js#L30). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `enabled` | `true` | [L32](physics/dynamic-solver.js#L32) |
| `iterations` | `6` | [L32](physics/dynamic-solver.js#L32) |
| `grid` | `new SpatialGrid()` | [L32](physics/dynamic-solver.js#L32) |
| `pairs` | `[]` | [L33](physics/dynamic-solver.js#L33) |
| `completePairs` | `false` | [L33](physics/dynamic-solver.js#L33) |
| `candidates` | `new Set()` | [L33](physics/dynamic-solver.js#L33) |
| `contact` | `{normal:[0,0,0],depth:0,capsule:{h:[0,0,0],q:[0,0,0],d:[0,0,0],normal:[0,0,0],distance:0}}` | [L33](physics/dynamic-solver.js#L33) |
| `relative` | `[0,0,0]` | [L34](physics/dynamic-solver.js#L34) |
| `trial` | `[0,0,0]` | [L34](physics/dynamic-solver.js#L34) |
| `impulse` | `[0,0,0]` | [L34](physics/dynamic-solver.js#L34) |
| `typedRelative` | `new Map()` | [L35](physics/dynamic-solver.js#L35) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor()` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L31](physics/dynamic-solver.js#L31) |
| `relativeVelocity(a, b)` | Consultar implementación y consumidores; miembro relative velocity. | [L37](physics/dynamic-solver.js#L37) |
| `releaseScratch()` | Libera o programa retiro de scratch. | [L43](physics/dynamic-solver.js#L43) |
| `solve(physics, entries, profile=null, joints=[])` | Consultar implementación y consumidores; miembro solve. | [L44](physics/dynamic-solver.js#L44) |
| `iterate(physics, pairs, iterations)` | Same ordered constraint kernel in the coordinator and the compute lane. | [L94](physics/dynamic-solver.js#L94) |


## physics/joints.js

Física de paso fijo y consultas; usar el estado autoritativo, no la proyección.

### JointSolver

Clase del módulo joints.js; Física de paso fijo y consultas; usar el estado autoritativo, no la proyección.

- Fuente: [physics/joints.js:6](physics/joints.js#L6). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `iterations` | `6` | [L7](physics/joints.js#L7) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor()` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L7](physics/joints.js#L7) |
| `solve(physics, entries, joints, dt)` | Consultar implementación y consumidores; miembro solve. | [L8](physics/joints.js#L8) |


## physics/parallel-contacts.js

Física de paso fijo y consultas; usar el estado autoritativo, no la proyección.

### ParallelContacts

Clase del módulo parallel-contacts.js; Física de paso fijo y consultas; usar el estado autoritativo, no la proyección.

- Fuente: [physics/parallel-contacts.js:48](physics/parallel-contacts.js#L48). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `admission` | `admission` | [L51](physics/parallel-contacts.js#L51) |
| `createWorker` | `createWorker` | [L51](physics/parallel-contacts.js#L51) |
| `local` | `[]` | [L52](physics/parallel-contacts.js#L52) |
| `remote` | `[]` | [L52](physics/parallel-contacts.js#L52) |
| `parent` | `null` | [L52](physics/parallel-contacts.js#L52) |
| `counts` | `null` | [L52](physics/parallel-contacts.js#L52) |
| `lane` | `null` | [L52](physics/parallel-contacts.js#L52) |
| `remoteIndex` | `null` | [L52](physics/parallel-contacts.js#L52) |
| `remoteRoster` | `null` | [L52](physics/parallel-contacts.js#L52) |
| `edges` | `null` | [L52](physics/parallel-contacts.js#L52) |
| `partition` | `null` | [L52](physics/parallel-contacts.js#L52) |
| `edgeLength` | `0` | [L52](physics/parallel-contacts.js#L52) |
| `actorIndices` | `new Map()` | [L52](physics/parallel-contacts.js#L52) |
| `velocities` | `new Set()` | [L52](physics/parallel-contacts.js#L52) |
| `worker` | `null` | [L53](physics/parallel-contacts.js#L53) |
| `control` | `null` | [L53](physics/parallel-contacts.js#L53) |
| `data` | `null` | [L53](physics/parallel-contacts.js#L53) |
| `disabled` | `false` | [L53](physics/parallel-contacts.js#L53) |
| `contactDisabled` | `false` | [L53](physics/parallel-contacts.js#L53) |
| `motionDisabled` | `false` | [L53](physics/parallel-contacts.js#L53) |
| `serialSamples` | `[]` | [L53](physics/parallel-contacts.js#L53) |
| `parallelSamples` | `[]` | [L53](physics/parallel-contacts.js#L53) |
| `motionSerial` | `[]` | [L53](physics/parallel-contacts.js#L53) |
| `motionParallel` | `[]` | [L53](physics/parallel-contacts.js#L53) |
| `idleSteps` | `0` | [L53](physics/parallel-contacts.js#L53) |
| `warm` | `null` | [L53](physics/parallel-contacts.js#L53) |
| `warmCounts` | `{motion:0,contacts:0}` | [L53](physics/parallel-contacts.js#L53) |
| `lastContacts` | `0` | [L53](physics/parallel-contacts.js#L53) |
| `stats` | `{partitionHits:0,partitionBuilds:0,partitionMisses:{capacity:0,bodyCount:0,pairCount:0,contactEdges:0,jointEdges:0,edgeCount:0,cold:0},jointMappingHits:0,packedWrittenBytes:0,…` | [L54](physics/parallel-contacts.js#L54) |
| `startedAt` | `performance.now()` (actualización) | [L80](physics/parallel-contacts.js#L80) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(admission, createWorker)` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L49](physics/parallel-contacts.js#L49) |
| `report()` | Devuelve informe de el objeto. | [L56](physics/parallel-contacts.js#L56) |
| `scratchBytes()` | Consultar implementación y consumidores; miembro scratch bytes. | [L57](physics/parallel-contacts.js#L57) |
| `recordPacked(written, compared)` | Consultar implementación y consumidores; miembro record packed. | [L58](physics/parallel-contacts.js#L58) |
| `close()` | Cierra el objeto. | [L59](physics/parallel-contacts.js#L59) |
| `maintain(previousContacts=0)` | Consultar implementación y consumidores; miembro maintain. | [L60](physics/parallel-contacts.js#L60) |
| `ready()` | Consultar implementación y consumidores; miembro ready. | [L68](physics/parallel-contacts.js#L68) |
| `deny(reason)` | Consultar implementación y consumidores; miembro deny. | [L74](physics/parallel-contacts.js#L74) |
| `start()` | Inicia el objeto. | [L75](physics/parallel-contacts.js#L75) |
| `contactCandidate(entries, pairs)` | Consultar implementación y consumidores; miembro contact candidate. | [L85](physics/parallel-contacts.js#L85) |
| `eligible(physics, entries, pairs)` | Consultar implementación y consumidores; miembro eligible. | [L91](physics/parallel-contacts.js#L91) |
| `serial(physics, solver, pairs, iterations, reason)` | Consultar implementación y consumidores; miembro serial. | [L105](physics/parallel-contacts.js#L105) |
| `motionCandidate(n)` | suffix while the authority integrates the prefix in the original order. | [L113](physics/parallel-contacts.js#L113) |
| `beginMotion(physics, bodies, dt, shapeFor)` | Consultar implementación y consumidores; miembro begin motion. | [L119](physics/parallel-contacts.js#L119) |
| `finishMotion(physics, batch)` | Consultar implementación y consumidores; miembro finish motion. | [L171](physics/parallel-contacts.js#L171) |
| `readMotion(batch, index, p, v)` | Lee motion. | [L183](physics/parallel-contacts.js#L183) |
| `worthwhile(serial, parallel)` | well; the complete candidate timing includes packing and the barrier. | [L190](physics/parallel-contacts.js#L190) |
| `rejectSample(serial, parallel, sample)` | the most recent eight trials and retain the original median/tail limits. | [L197](physics/parallel-contacts.js#L197) |
| `recordMotion(batch)` | Consultar implementación y consumidores; miembro record motion. | [L202](physics/parallel-contacts.js#L202) |
| `contactPartition(entries, pairs, joints, budget)` | Consultar implementación y consumidores; miembro contact partition. | [L210](physics/parallel-contacts.js#L210) |
| `solve(physics, solver, entries, pairs, iterations, joints)` | Consultar implementación y consumidores; miembro solve. | [L252](physics/parallel-contacts.js#L252) |


## physics/physics.js

Física de paso fijo y consultas; usar el estado autoritativo, no la proyección.

### Physics

Sistema de colisiones, cuerpos, consultas y movimiento. Se ejecuta a paso fijo en el Worker.

- Fuente: [physics/physics.js:138](physics/physics.js#L138). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `world` | `world` | [L140](physics/physics.js#L140) |
| `autoSleep` | `!!autoSleep` | [L141](physics/physics.js#L141) |
| `autoSleepState` | `this.autoSleep?new WeakMap():null` | [L141](physics/physics.js#L141) |
| `gravity` | `physicsFields.gravity.value.slice()` | [L142](physics/physics.js#L142) |
| `grid` | `new SpatialGrid()` | [L143](physics/physics.js#L143) |
| `staticCache` | `new Map()` | [L144](physics/physics.js#L144) |
| `dynamicQueryColliders` | `[]` | [L145](physics/physics.js#L145) |
| `queryStats` | `{staticCandidates:0,dynamicCandidates:0,streamedCandidates:0}` | [L146](physics/physics.js#L146) |
| `indexRevision` | `-1` | [L147](physics/physics.js#L147) |
| `indexGeneration` | `0` | [L148](physics/physics.js#L148) |
| `lastStepIndexGeneration` | `-1` | [L149](physics/physics.js#L149) |
| `streaming` | `new PhysicsStreaming(world)` | [L150](physics/physics.js#L150) |
| `solver` | `new DynamicSolver()` | [L150](physics/physics.js#L150) |
| `jointSolver` | `new JointSolver()` | [L150](physics/physics.js#L150) |
| `angular` | `new SphereAngular()` | [L150](physics/physics.js#L150) |
| `triggerPairs` | `new Map()` | [L151](physics/physics.js#L151) |
| `triggerEvents` | `[]` | [L151](physics/physics.js#L151) |
| `stats` | `{}` | [L151](physics/physics.js#L151) |
| `stepBodies` | `[]` | [L153](physics/physics.js#L153) |
| `stepCharacters` | `[]` | [L153](physics/physics.js#L153) |
| `stepJoints` | `[]` | [L153](physics/physics.js#L153) |
| `characterAnchors` | `[]` | [L153](physics/physics.js#L153) |
| `dynamicEntries` | `[]` | [L154](physics/physics.js#L154) |
| `entryPool` | `[]` | [L154](physics/physics.js#L154) |
| `stepPosition` | `[0,0,0]` | [L155](physics/physics.js#L155) |
| `stepRemain` | `[0,0,0]` | [L155](physics/physics.js#L155) |
| `stepFloat32` | `new Float32Array(3)` | [L156](physics/physics.js#L156) |
| `stepFloat64` | `new Float64Array(3)` | [L156](physics/physics.js#L156) |
| `candidateScratch` | `new Set()` | [L157](physics/physics.js#L157) |
| `streamCandidates` | `new Set()` | [L157](physics/physics.js#L157) |
| `candidateBounds` | `{min:[0,0,0],max:[0,0,0]}` | [L158](physics/physics.js#L158) |
| `motionBounds` | `{min:[0,0,0],max:[0,0,0]}` | [L158](physics/physics.js#L158) |
| `sweepHit` | `{normal:[0,0,0],fraction:0}` | [L159](physics/physics.js#L159) |
| `bestSweep` | `{normal:[0,0,0],fraction:0}` | [L159](physics/physics.js#L159) |
| `indexScratch` | `new Map()` | [L160](physics/physics.js#L160) |
| `rayGrid` | `null` | [L160](physics/physics.js#L160) |
| `rayRoster` | `[]` | [L160](physics/physics.js#L160) |
| `rayRevision` | `-1` | [L160](physics/physics.js#L160) |
| `raySource` | `null` | [L160](physics/physics.js#L160) |
| `profileSteps` | `false` | [L160](physics/physics.js#L160) |
| `nextPairs` | `new Map()` (actualización) | [L476](physics/physics.js#L476) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(world, {autoSleep=false}={})` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L139](physics/physics.js#L139) |
| `supportsMotion(actant)` | identity authored container is safe; moving/transformed ancestors are not. | [L164](physics/physics.js#L164) |
| `supportsMotionParent(parent)` | Consultar implementación y consumidores; miembro supports motion parent. | [L168](physics/physics.js#L168) |
| `validateGameplay(root)` | transformed parent unsupported by this solver. Fail before the first tick. | [L182](physics/physics.js#L182) |
| `releaseDestroyed()` | emitting gameplay exit events or rebuilding collision shapes in edit mode. | [L192](physics/physics.js#L192) |
| `refreshIndex()` | Consultar implementación y consumidores; miembro refresh index. | [L205](physics/physics.js#L205) |
| `candidates(p, h, d, reuse=false)` | Consultar implementación y consumidores; miembro candidates. | [L245](physics/physics.js#L245) |
| `accepts(c, other)` | Consultar implementación y consumidores; miembro accepts. | [L254](physics/physics.js#L254) |
| `castCharacter(c, cfg, p, d)` | Consultar implementación y consumidores; miembro cast character. | [L255](physics/physics.js#L255) |
| `characterOverlap(c, cfg, p)` | Consultar implementación y consumidores; miembro character overlap. | [L264](physics/physics.js#L264) |
| `setCharacterMove(actant, x, z)` | Establece character move. | [L272](physics/physics.js#L272) |
| `jump(actant)` | Consultar implementación y consumidores; miembro jump. | [L278](physics/physics.js#L278) |
| `wake(actant)` | Consultar implementación y consumidores; miembro wake. | [L279](physics/physics.js#L279) |
| `preserveTriggers(actant)` | Consultar implementación y consumidores; miembro preserve triggers. | [L280](physics/physics.js#L280) |
| `trackTriggers(c, p, h, precise=null, bodyShape=null)` | Consultar implementación y consumidores; miembro track triggers. | [L281](physics/physics.js#L281) |
| `clearRayIndex()` | Limpia ray index. | [L289](physics/physics.js#L289) |
| `boundedRayCandidates(b)` | Consultar implementación y consumidores; miembro bounded ray candidates. | [L290](physics/physics.js#L290) |
| `queryShapes(b=null, indexedRay=false)` | Consultar implementación y consumidores; miembro query shapes. | [L321](physics/physics.js#L321) |
| `sphereHits(origin, radius, direction, {maxDistance=1000,layerMask=0xffffffff,exclude=null,includeTriggers=false,filter=null}={})` | Consultar implementación y consumidores; miembro sphere hits. | [L338](physics/physics.js#L338) |
| `sphereCastAll(origin, radius, direction, options)` | Consultar implementación y consumidores; miembro sphere cast all. | [L351](physics/physics.js#L351) |
| `sphereCast(origin, radius, direction, options)` | Consultar implementación y consumidores; miembro sphere cast. | [L352](physics/physics.js#L352) |
| `rayHits(origin, direction, { maxDistance = Infinity, layerMask = 0xffffffff, exclude = null, includeTriggers = false } = {})` | Consultar implementación y consumidores; miembro ray hits. | [L357](physics/physics.js#L357) |
| `raycastAll(origin, direction, options)` | Consultar implementación y consumidores; miembro raycast all. | [L369](physics/physics.js#L369) |
| `raycast(origin, direction, options)` | Consultar implementación y consumidores; miembro raycast. | [L370](physics/physics.js#L370) |
| `sweepBody(c, s, p, delta, out=null)` | Consultar implementación y consumidores; miembro sweep body. | [L375](physics/physics.js#L375) |
| `trackBodyTriggers(c, s, p)` | Consultar implementación y consumidores; miembro track body triggers. | [L401](physics/physics.js#L401) |
| `correctDynamic(entry, delta)` | Clamp solver corrections against static geometry and missing streamed regions. | [L405](physics/physics.js#L405) |
| `angularBody(actant)` | Consultar implementación y consumidores; miembro angular body. | [L416](physics/physics.js#L416) |
| `applyTorque(actant, torque)` | Aplica torque. | [L423](physics/physics.js#L423) |
| `applyAngularImpulse(actant, impulse)` | Aplica angular impulse. | [L424](physics/physics.js#L424) |
| `applyImpulseAtPoint(actant, impulse, point)` | Apply a world-space impulse to an opted-in sphere at a world-space point. | [L426](physics/physics.js#L426) |
| `stepCharactersWithInput(chars, stream, dt, readPlayerInput, cameraRelativeMove)` | Consultar implementación y consumidores; miembro step characters with input. | [L432](physics/physics.js#L432) |
| `canAutoSleep(rb, c, entry, autoSupport)` | Comprueba si admite auto sleep. | [L446](physics/physics.js#L446) |
| `step(dt, readPlayerInput, cameraRelativeMove, presentation=null, frame=-1)` | Consultar implementación y consumidores; miembro step. | [L451](physics/physics.js#L451) |


## physics/spatial.js

Física de paso fijo y consultas; usar el estado autoritativo, no la proyección.

### SpatialGrid

Clase del módulo spatial.js; Física de paso fijo y consultas; usar el estado autoritativo, no la proyección.

- Fuente: [physics/spatial.js:17](physics/spatial.js#L17). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `cellSize` | `cellSize` | [L18](physics/spatial.js#L18) |
| `maxCells` | `maxCells` | [L18](physics/spatial.js#L18) |
| `cells` | `new Map()` | [L18](physics/spatial.js#L18) |
| `large` | `[]` | [L18](physics/spatial.js#L18) |
| `entries` | `[]` | [L18](physics/spatial.js#L18) |
| `freeCells` | `[]` | [L18](physics/spatial.js#L18) |
| `orderedRanges` | `null` | [L18](physics/spatial.js#L18) |
| `previousRange` | `{lo:[0,0,0],hi:[0,0,0],count:0}` | [L18](physics/spatial.js#L18) |
| `scratchRange` | `{lo:[0,0,0],hi:[0,0,0],count:0}` | [L18](physics/spatial.js#L18) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(cellSize=4, maxCells=256)` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L18](physics/spatial.js#L18) |
| `range(b, out=null)` | Consultar implementación y consumidores; miembro range. | [L19](physics/spatial.js#L19) |
| `clear(reuse=false)` | Limpia el objeto. | [L30](physics/spatial.js#L30) |
| `insert(entry, range=null)` | Consultar implementación y consumidores; miembro insert. | [L36](physics/spatial.js#L36) |
| `storeRange(index, r)` | memberships in a compact numeric array; preserve the original cell order. | [L40](physics/spatial.js#L40) |
| `syncOrdered(entries)` | Consultar implementación y consumidores; miembro sync ordered. | [L41](physics/spatial.js#L41) |
| `updateOrdered(index, entry)` | Actualiza ordered. | [L52](physics/spatial.js#L52) |
| `query(b, out=null, afterIndex=-1, borrowSingleton=false, syncedRange=false)` | Consultar implementación y consumidores; miembro query. | [L67](physics/spatial.js#L67) |


## physics/streaming.js

Física de paso fijo y consultas; usar el estado autoritativo, no la proyección.

### PhysicsStreaming

or null for a known empty tile. Promises are committed at fixed-tick boundaries.

- Fuente: [physics/streaming.js:10](physics/streaming.js#L10). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `world` | `world` | [L11](physics/streaming.js#L11) |
| `origin` | `world?.origin??[0,0,0]` | [L11](physics/streaming.js#L11) |
| `grid` | `new SpatialGrid()` | [L11](physics/streaming.js#L11) |
| `tiles` | `new Map()` | [L11](physics/streaming.js#L11) |
| `pending` | `new Map()` | [L11](physics/streaming.js#L11) |
| `errors` | `new Map()` | [L11](physics/streaming.js#L11) |
| `anchors` | `[]` | [L11](physics/streaming.js#L11) |
| `enabled` | `false` | [L11](physics/streaming.js#L11) |
| `revision` | `0` | [L11](physics/streaming.js#L11) |
| `lastSignature` | `null` | [L11](physics/streaming.js#L11) |
| `settled` | `false` | [L11](physics/streaming.js#L11) |
| `loaded` | `0` (actualización) | [L12](physics/streaming.js#L12) |
| `unloaded` | `0` (actualización) | [L12](physics/streaming.js#L12) |
| `blockedActors` | `0` (actualización) | [L12](physics/streaming.js#L12) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(world=null)` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L11](physics/streaming.js#L11) |
| `resetStats()` | Reinicia stats. | [L12](physics/streaming.js#L12) |
| `configure({source,chunkSize=32,loadRadius=1,retainRadius=2,maxChunks=49,maxPending=2,loadsPerTick=2,maxBoxesPerChunk=4096,maxResidentBoxes=8192,maxHeightSamplesPerChunk=66049,maxResidentHeightBytes=4*1024*1024,maxMeshTrianglesPerChunk=16384,maxResidentMeshBytes=4*1024*1024,cookInWorker=false}={})` | Configura el objeto. | [L13](physics/streaming.js#L13) |
| `disable()` | Consultar implementación y consumidores; miembro disable. | [L17](physics/streaming.js#L17) |
| `setAnchors(anchors)` | Establece anchors. | [L18](physics/streaming.js#L18) |
| `coords(p)` | Consultar implementación y consumidores; miembro coords. | [L19](physics/streaming.js#L19) |
| `shiftEntry(e, x, z)` | Consultar implementación y consumidores; miembro shift entry. | [L20](physics/streaming.js#L20) |
| `syncOrigin()` | Consultar implementación y consumidores; miembro sync origin. | [L21](physics/streaming.js#L21) |
| `ready(b)` | Consultar implementación y consumidores; miembro ready. | [L22](physics/streaming.js#L22) |
| `decode(x, z, data)` | Consultar implementación y consumidores; miembro decode. | [L24](physics/streaming.js#L24) |
| `update(defaultAnchors=[])` | Actualiza el objeto. | [L39](physics/streaming.js#L39) |
| `retryFailed()` | Consultar implementación y consumidores; miembro retry failed. | [L58](physics/streaming.js#L58) |
| `report()` | Devuelve informe de el objeto. | [L59](physics/streaming.js#L59) |


## renderer/adaptive-quality.js

Renderizado WebGPU y subsistemas gráficos. Main; no usar como ciclo de simulación alternativo.

### QualityPolicy

Clase del módulo adaptive-quality.js; Renderizado WebGPU y subsistemas gráficos. Main; no usar como ciclo de simulación alternativo.

- Fuente: [renderer/adaptive-quality.js:72](renderer/adaptive-quality.js#L72). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `level` | `BASE_QUALITY_LEVEL` | [L73](renderer/adaptive-quality.js#L73) |
| `lastChange` | `-Infinity` | [L73](renderer/adaptive-quality.js#L73) |
| `over` | `0` (actualización) | [L74](renderer/adaptive-quality.js#L74) |
| `under` | `0` (actualización) | [L74](renderer/adaptive-quality.js#L74) |
| `lastSample` | `null` (actualización) | [L74](renderer/adaptive-quality.js#L74) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor()` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L73](renderer/adaptive-quality.js#L73) |
| `reset()` | Reinicia el objeto. | [L74](renderer/adaptive-quality.js#L74) |
| `observe({ms,budget,now,source='gpu',bestEffort=false,allowRecovery=true})` | Consultar implementación y consumidores; miembro observe. | [L75](renderer/adaptive-quality.js#L75) |

### AdaptiveQuality

Coordina ajustes gráficos según perfil y presupuesto temporal; no reduce texturas fuente arbitrariamente.

- Fuente: [renderer/adaptive-quality.js:97](renderer/adaptive-quality.js#L97). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `r` | `renderer` | [L98](renderer/adaptive-quality.js#L98) |
| `policy` | `new QualityPolicy()` | [L98](renderer/adaptive-quality.js#L98) |
| `enabled` | `false` | [L98](renderer/adaptive-quality.js#L98) |
| `targetFPS` | `DEFAULT_PRESENTATION_FPS` | [L98](renderer/adaptive-quality.js#L98) |
| `adaptPost` | `true` | [L98](renderer/adaptive-quality.js#L98) |
| `adaptShadows` | `true` | [L98](renderer/adaptive-quality.js#L98) |
| `adaptLOD` | `true` | [L98](renderer/adaptive-quality.js#L98) |
| `adaptResolution` | `true` | [L98](renderer/adaptive-quality.js#L98) |
| `minResolutionScale` | `MIN_RESOLUTION_SCALE` | [L98](renderer/adaptive-quality.js#L98) |
| `bestEffort` | `false` | [L98](renderer/adaptive-quality.js#L98) |
| `suspended` | `0` | [L98](renderer/adaptive-quality.js#L98) |
| `transitions` | `[]` | [L98](renderer/adaptive-quality.js#L98) |
| `signature` | `[]` | [L98](renderer/adaptive-quality.js#L98) |
| `effectiveTargetFPS` | `this.targetFPS` (actualización) | [L103](renderer/adaptive-quality.js#L103) |
| `headroomFrames` | `0` (actualización) | [L105](renderer/adaptive-quality.js#L105) |
| `minFrame` | `this.r.renderSerial+1` (actualización) | [L105](renderer/adaptive-quality.js#L105) |
| `lastFrame` | `-1` (actualización) | [L105](renderer/adaptive-quality.js#L105) |
| `nextFallback` | `0` (actualización) | [L105](renderer/adaptive-quality.js#L105) |
| `fallback` | `[]` (actualización) | [L105](renderer/adaptive-quality.js#L105) |
| `signatureValid` | `false` (actualización) | [L105](renderer/adaptive-quality.js#L105) |
| `lastSource` | `null` (actualización) | [L105](renderer/adaptive-quality.js#L105) |
| `lastMs` | `null` (actualización) | [L105](renderer/adaptive-quality.js#L105) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(renderer)` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L98](renderer/adaptive-quality.js#L98) |
| `configure({enabled=this.enabled,targetFPS=this.targetFPS,adaptPost=this.adaptPost,adaptShadows=this.adaptShadows,adaptLOD=this.adaptLOD,adaptResolution=this.adaptResolution,minResolutionScale=this.minResolutionScale,bestEffort=this.bestEffort,lightStart=false}={})` | Configura el objeto. | [L99](renderer/adaptive-quality.js#L99) |
| `resetSampling()` | Reinicia sampling. | [L105](renderer/adaptive-quality.js#L105) |
| `suspend()` | Consultar implementación y consumidores; miembro suspend. | [L106](renderer/adaptive-quality.js#L106) |
| `report()` | Devuelve informe de el objeto. | [L107](renderer/adaptive-quality.js#L107) |
| `settingsChanged(target)` | Compare authored values in reusable storage; no transient arrays or joined string per frame. | [L109](renderer/adaptive-quality.js#L109) |
| `render(camera, {now=performance.now(),frameTimeMs=null,cpuGameMs=null,fps=0,hidden=false,timing=null}={})` | Renderiza el objeto. | [L117](renderer/adaptive-quality.js#L117) |
| `gpuObservation(budget, now)` | Consultar implementación y consumidores; miembro gpu observation. | [L128](renderer/adaptive-quality.js#L128) |
| `fallbackObservation(frameTimeMs, cpuGameMs, budget, now)` | Consultar implementación y consumidores; miembro fallback observation. | [L134](renderer/adaptive-quality.js#L134) |
| `workerObservation(timing, budget, now)` | Consultar implementación y consumidores; miembro worker observation. | [L150](renderer/adaptive-quality.js#L150) |
| `acceptObservation(observation)` | Consultar implementación y consumidores; miembro accept observation. | [L158](renderer/adaptive-quality.js#L158) |
| `renderWithPlan(camera, timing)` | Renderiza with plan. | [L169](renderer/adaptive-quality.js#L169) |


## renderer/clusters.js

Renderizado WebGPU y subsistemas gráficos. Main; no usar como ciclo de simulación alternativo.

### ClusterManager

Clase del módulo clusters.js; Renderizado WebGPU y subsistemas gráficos. Main; no usar como ciclo de simulación alternativo.

- Fuente: [renderer/clusters.js:58](renderer/clusters.js#L58). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `r` | `renderer` | [L60](renderer/clusters.js#L60) |
| `device` | `renderer.device` | [L60](renderer/clusters.js#L60) |
| `resources` | `renderer.resources` | [L60](renderer/clusters.js#L60) |
| `enabled` | `true` | [L61](renderer/clusters.js#L61) |
| `minLights` | `8` | [L61](renderer/clusters.js#L61) |
| `tileSize` | `96` | [L61](renderer/clusters.js#L61) |
| `depthSlices` | `16` | [L61](renderer/clusters.js#L61) |
| `maxBytes` | `8*1024*1024` | [L61](renderer/clusters.js#L61) |
| `data` | `new ArrayBuffer(112)` | [L62](renderer/clusters.js#L62) |
| `f` | `new Float32Array(this.data)` | [L62](renderer/clusters.js#L62) |
| `u` | `new Uint32Array(this.data)` | [L62](renderer/clusters.js#L62) |
| `uniform` | `this.resources.buffer('cluster parameters',112,GPUBufferUsage.UNIFORM\|GPUBufferUsage.COPY_DST)` | [L63](renderer/clusters.js#L63) |
| `listBytes` | `0` | [L64](renderer/clusters.js#L64) |
| `active` | `false` | [L64](renderer/clusters.js#L64) |
| `count` | `0` | [L64](renderer/clusters.js#L64) |
| `dispatches` | `0` | [L64](renderer/clusters.js#L64) |
| `cache` | `true` | [L65](renderer/clusters.js#L65) |
| `valid` | `false` | [L65](renderer/clusters.js#L65) |
| `cachedParams` | `new Uint32Array(28)` | [L65](renderer/clusters.js#L65) |
| `cachedPositions` | `new Float32Array(0)` | [L65](renderer/clusters.js#L65) |
| `cached` | `false` | [L65](renderer/clusters.js#L65) |
| `pipeline` | `await this.device.createComputePipelineAsync({layout:'auto',compute:{module:await module(clusterWGSL,'cluster lights'),entryPoint:'main'}})` (actualización) | [L67](renderer/clusters.js#L67) |
| `lists` | `this.resources.buffer('cluster light lists',bytes,GPUBufferUsage.STORAGE\|GPUBufferUsage.COPY_SRC)` (actualización) | [L77](renderer/clusters.js#L77) |
| `renderGroup` | `null` (actualización) | [L78](renderer/clusters.js#L78) |
| `computeGroup` | `null` (actualización) | [L78](renderer/clusters.js#L78) |
| `environmentRevision` | `r.environment?.revision` (actualización) | [L80](renderer/clusters.js#L80) |
| `boundLightBuffer` | `r.lightBuffer` (actualización) | [L82](renderer/clusters.js#L82) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(renderer)` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L59](renderer/clusters.js#L59) |
| `async init(module)` | Consultar implementación y consumidores; miembro init. | [L67](renderer/clusters.js#L67) |
| `prepare(count, near, far)` | Prepara el objeto. | [L68](renderer/clusters.js#L68) |
| `render(encoder)` | Renderiza el objeto. | [L93](renderer/clusters.js#L93) |
| `submitted()` | Consultar implementación y consumidores; miembro submitted. | [L103](renderer/clusters.js#L103) |
| `async measure()` | Consultar implementación y consumidores; miembro measure. | [L104](renderer/clusters.js#L104) |
| `stats()` | Consultar implementación y consumidores; miembro stats. | [L115](renderer/clusters.js#L115) |


## renderer/color-lut.js

Renderizado WebGPU y subsistemas gráficos. Main; no usar como ciclo de simulación alternativo.

### ColorLUT

Clase del módulo color-lut.js; Renderizado WebGPU y subsistemas gráficos. Main; no usar como ciclo de simulación alternativo.

- Fuente: [renderer/color-lut.js:59](renderer/color-lut.js#L59). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `device` | `device` | [L60](renderer/color-lut.js#L60) |
| `resources` | `resources` | [L60](renderer/color-lut.js#L60) |
| `enabled` | `false` | [L60](renderer/color-lut.js#L60) |
| `intensity` | `.65` | [L60](renderer/color-lut.js#L60) |
| `look` | `'natural'` | [L60](renderer/color-lut.js#L60) |
| `resolution` | `17` | [L60](renderer/color-lut.js#L60) |
| `custom` | `null` | [L60](renderer/color-lut.js#L60) |
| `revision` | `0` | [L60](renderer/color-lut.js#L60) |
| `active` | `null` | [L60](renderer/color-lut.js#L60) |
| `fallback` | `uploadLUT(this.device,this.resources,{title:'fallback',size:1,min:[0,0,0],max:[1,1,1],data:new Float32Array(3)})` (actualización) | [L61](renderer/color-lut.js#L61) |
| `key` | `null` (actualización) | [L65](renderer/color-lut.js#L65) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(device, resources)` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L60](renderer/color-lut.js#L60) |
| `init()` | Consultar implementación y consumidores; miembro init. | [L61](renderer/color-lut.js#L61) |
| `setLook(name)` | Establece look. | [L62](renderer/color-lut.js#L62) |
| `loadCube(text)` | Carga cube. | [L63](renderer/color-lut.js#L63) |
| `prepare(active)` | Prepara el objeto. | [L64](renderer/color-lut.js#L64) |
| `get bytes()` | Consultar implementación y consumidores; miembro bytes. | [L72](renderer/color-lut.js#L72) |


## renderer/environment-video.js

Renderizado WebGPU y subsistemas gráficos. Main; no usar como ciclo de simulación alternativo.

### VideoIBL

writes before rendering, without a second cube or per-frame fences.

- Fuente: [renderer/environment-video.js:85](renderer/environment-video.js#L85). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `env` | `env` | [L86](renderer/environment-video.js#L86) |
| `media` | `media` | [L86](renderer/environment-video.js#L86) |
| `options` | `options` | [L86](renderer/environment-video.js#L86) |
| `lastTime` | `-Infinity` | [L86](renderer/environment-video.js#L86) |
| `lastFrame` | `null` | [L86](renderer/environment-video.js#L86) |
| `updates` | `0` | [L86](renderer/environment-video.js#L86) |
| `status` | `'ready'` | [L86](renderer/environment-video.js#L86) |
| `sampler` | `env.device.createSampler({magFilter:'linear',minFilter:'linear'})` | [L86](renderer/environment-video.js#L86) |
| `playRequested` | `false` | [L86](renderer/environment-video.js#L86) |
| `frameRevision` | `0` | [L87](renderer/environment-video.js#L87) |
| `onSeek` | `()=>{this.frameRevision++;}` | [L87](renderer/environment-video.js#L87) |
| `frameCallback` | `v.requestVideoFrameCallback(onFrame)` | [L88](renderer/environment-video.js#L88) |
| `filterPending` | `this.init().catch(error=>{this.filterError=String(error.message??error);this.error=this.filterError;this.status='error';console.error('Video IBL pipeline failed',error);}).fin…` (actualización) | [L96](renderer/environment-video.js#L96) |
| `filterError` | `String(error.message??error)` (actualización) | [L96](renderer/environment-video.js#L96) |
| `error` | `this.filterError` (actualización) | [L96](renderer/environment-video.js#L96) |
| `sh` | `null` (actualización) | [L112](renderer/environment-video.js#L112) |
| `params` | `null` (actualización) | [L112](renderer/environment-video.js#L112) |
| `views` | `null` (actualización) | [L112](renderer/environment-video.js#L112) |
| `size` | `0` (actualización) | [L112](renderer/environment-video.js#L112) |
| `external` | `null` (actualización) | [L114](renderer/environment-video.js#L114) |
| `heldFrame` | `null` (actualización) | [L116](renderer/environment-video.js#L116) |
| `heldExternal` | `null` (actualización) | [L116](renderer/environment-video.js#L116) |
| `skyBindGroup` | `null` (actualización) | [L116](renderer/environment-video.js#L116) |
| `heldRevision` | `null` (actualización) | [L116](renderer/environment-video.js#L116) |
| `heldTime` | `-Infinity` (actualización) | [L116](renderer/environment-video.js#L116) |
| `skyUpdates` | `(this.skyUpdates??0)+1` (actualización) | [L133](renderer/environment-video.js#L133) |
| `lastSkyRevision` | `frame` (actualización) | [L133](renderer/environment-video.js#L133) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(env, media, options)` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L86](renderer/environment-video.js#L86) |
| `async init()` | Consultar implementación y consumidores; miembro init. | [L90](renderer/environment-video.js#L90) |
| `ensureFilter()` | Garantiza filter. | [L94](renderer/environment-video.js#L94) |
| `allocate(size)` | Consultar implementación y consumidores; miembro allocate. | [L98](renderer/environment-video.js#L98) |
| `releaseScratch()` | Libera o programa retiro de scratch. | [L112](renderer/environment-video.js#L112) |
| `pause()` | Pausa el objeto. | [L113](renderer/environment-video.js#L113) |
| `close()` | Cierra el objeto. | [L114](renderer/environment-video.js#L114) |
| `copySH(encoder)` | Copia sh. | [L115](renderer/environment-video.js#L115) |
| `releaseFrame()` | Libera o programa retiro de frame. | [L116](renderer/environment-video.js#L116) |
| `prepare(encoder, time, {lighting=this.env.enabled,sky=this.env.skyVisible,frameRate=0}={})` | Prepara el objeto. | [L117](renderer/environment-video.js#L117) |
| `report()` | Devuelve informe de el objeto. | [L156](renderer/environment-video.js#L156) |


## renderer/environment.js

Renderizado WebGPU y subsistemas gráficos. Main; no usar como ciclo de simulación alternativo.

### WeatherController

Clase del módulo environment.js; Renderizado WebGPU y subsistemas gráficos. Main; no usar como ciclo de simulación alternativo.

- Fuente: [renderer/environment.js:228](renderer/environment.js#L228). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `qualityPreset` | `preset` (actualización) | [L232](renderer/environment.js#L232) |
| `manualQuality` | `manual` (actualización) | [L232](renderer/environment.js#L232) |
| `processing` | `values` (actualización) | [L232](renderer/environment.js#L232) |
| `clock` | `clock` | [L236](renderer/environment.js#L236) |
| `enabled` | `false` | [L236](renderer/environment.js#L236) |
| `current` | `WEATHER_CLEAR` | [L236](renderer/environment.js#L236) |
| `from` | `this.target=WEATHER_CLEAR` | [L236](renderer/environment.js#L236) |
| `target` | `WEATHER_CLEAR` | [L236](renderer/environment.js#L236) |
| `time` | `0` | [L236](renderer/environment.js#L236) |
| `start` | `0` | [L236](renderer/environment.js#L236) |
| `duration` | `0` | [L236](renderer/environment.js#L236) |
| `progress` | `1` | [L236](renderer/environment.js#L236) |
| `frame` | `null` | [L236](renderer/environment.js#L236) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `configureQuality(preset, policy, manual=weatherQualityDefaults)` | Configura quality. | [L229](renderer/environment.js#L229) |
| `refreshQuality(policy)` | Consultar implementación y consumidores; miembro refresh quality. | [L234](renderer/environment.js#L234) |
| `constructor(clock=null)` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L236](renderer/environment.js#L236) |
| `transitionTo(options, {duration=5,time=this.clock?.()??this.time}={})` | Consultar implementación y consumidores; miembro transition to. | [L237](renderer/environment.js#L237) |
| `prepare(time)` | Prepara el objeto. | [L242](renderer/environment.js#L242) |
| `disable()` | Consultar implementación y consumidores; miembro disable. | [L251](renderer/environment.js#L251) |
| `report()` | Devuelve informe de el objeto. | [L252](renderer/environment.js#L252) |

### EnvironmentManager

Clase del módulo environment.js; Renderizado WebGPU y subsistemas gráficos. Main; no usar como ciclo de simulación alternativo.

- Fuente: [renderer/environment.js:479](renderer/environment.js#L479). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `wind` | `new WindField(renderer.world)` | [L480](renderer/environment.js#L480) |
| `weather` | `new WeatherController(()=>renderer.lastGameTime??0)` | [L480](renderer/environment.js#L480) |
| `r` | `renderer` | [L480](renderer/environment.js#L480) |
| `device` | `renderer.device` | [L480](renderer/environment.js#L480) |
| `resources` | `renderer.resources` | [L480](renderer/environment.js#L480) |
| `enabled` | `false` | [L480](renderer/environment.js#L480) |
| `intensity` | `1` | [L480](renderer/environment.js#L480) |
| `background` | `true` | [L480](renderer/environment.js#L480) |
| `backgroundOnly` | `false` | [L480](renderer/environment.js#L480) |
| `backgroundIntensity` | `null` | [L480](renderer/environment.js#L480) |
| `ambient` | `{color:lightingFields.color.value.slice(),intensity:lightingFields.intensity.value}` | [L480](renderer/environment.js#L480) |
| `proceduralSource` | `proceduralSky` | [L480](renderer/environment.js#L480) |
| `preparedHDR` | `null` | [L480](renderer/environment.js#L480) |
| `probes` | `[]` | [L480](renderer/environment.js#L480) |
| `probeLayers` | `[]` | [L480](renderer/environment.js#L480) |
| `data` | `new Float32Array(ENV_WORDS)` | [L480](renderer/environment.js#L480) |
| `uniform` | `this.resources.buffer('environment SH',this.data.byteLength,GPUBufferUsage.UNIFORM\|GPUBufferUsage.COPY_DST)` | [L480](renderer/environment.js#L480) |
| `sampler` | `this.device.createSampler({magFilter:'linear',minFilter:'linear',mipmapFilter:'linear'})` | [L480](renderer/environment.js#L480) |
| `source` | `proceduralSky` | [L480](renderer/environment.js#L480) |
| `skyFallback` | `this.resources.texture('environment HDR fallback',{size:[1,1,1],format:'rgba8uint',usage:GPUTextureUsage.TEXTURE_BINDING},4).createView()` | [L480](renderer/environment.js#L480) |
| `skySampler` | `this.device.createSampler({magFilter:'linear',minFilter:'linear',addressModeU:'repeat'})` | [L480](renderer/environment.js#L480) |
| `skyFloatFallback` | `this.resources.texture('environment compressed HDR fallback',{size:[1,1,1],format:'rgba16float',usage:GPUTextureUsage.TEXTURE_BINDING},8).createView()` | [L480](renderer/environment.js#L480) |
| `size` | `32` | [L480](renderer/environment.js#L480) |
| `revision` | `0` | [L480](renderer/environment.js#L480) |
| `dirty` | `true` | [L480](renderer/environment.js#L480) |
| `backgroundPrepared` | `undefined` (actualización) | [L487](renderer/environment.js#L487) |
| `video` | `null` (actualización) | [L489](renderer/environment.js#L489) |
| `iblAttempt` | `null` (actualización) | [L490](renderer/environment.js#L490) |
| `dominantSource` | `dominant` (actualización) | [L492](renderer/environment.js#L492) |
| `hdrRequest` | `request` (actualización) | [L507](renderer/environment.js#L507) |
| `backgroundRequest` | `request` (actualización) | [L519](renderer/environment.js#L519) |
| `videoFrameRate` | `rate` (actualización) | [L546](renderer/environment.js#L546) |
| `independentSkyAttempt` | `null` (actualización) | [L561](renderer/environment.js#L561) |
| `independentSky` | `null` (actualización) | [L562](renderer/environment.js#L562) |
| `independentSkyRequest` | `new AbortController()` (actualización) | [L571](renderer/environment.js#L571) |
| `independentSkyTask` | `null` (actualización) | [L587](renderer/environment.js#L587) |
| `directHDR` | `prepared` (actualización) | [L621](renderer/environment.js#L621) |
| `qualityPreset` | `preset` (actualización) | [L625](renderer/environment.js#L625) |
| `manualSize` | `manual` (actualización) | [L625](renderer/environment.js#L625) |
| `iblRequest` | `request` (actualización) | [L687](renderer/environment.js#L687) |
| `iblTask` | `null` (actualización) | [L710](renderer/environment.js#L710) |
| `bakedProbeLighting` | `lighting` (actualización) | [L727](renderer/environment.js#L727) |
| `bakedProbesValid` | `lighting?this.enabled&&this.r.bakingLights!=='off':undefined` (actualización) | [L727](renderer/environment.js#L727) |
| `probeOrigin` | `null` (actualización) | [L727](renderer/environment.js#L727) |
| `probesEnabled` | `this.enabled` (actualización) | [L847](renderer/environment.js#L847) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(renderer)` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L480](renderer/environment.js#L480) |
| `setHDR(width, height, pixels, {size=32}={})` | Establece hdr. | [L481](renderer/environment.js#L481) |
| `replaceEnvironmentSource(source, dominant, size, prepared=null, preserveSky=false)` | and procedural reset. Pixels without a recoverable origin remain borrowed. | [L484](renderer/environment.js#L484) |
| `async prepareVideo(source, options={})` | The prepared descriptor retains source identity, never decoded frames. | [L495](renderer/environment.js#L495) |
| `async loadVideo(source, options={})` | Carga video. | [L505](renderer/environment.js#L505) |
| `async loadBackgroundVideo(source, options={})` | owning or rebuilding its cube. The combined legacy API remains unchanged. | [L516](renderer/environment.js#L516) |
| `closeVideo(p)` | Cierra video. | [L530](renderer/environment.js#L530) |
| `releaseVideo()` | Libera o programa retiro de video. | [L535](renderer/environment.js#L535) |
| `reopenVideo(prepared)` | Consultar implementación y consumidores; miembro reopen video. | [L536](renderer/environment.js#L536) |
| `get skyPrepared()` | Consultar implementación y consumidores; miembro sky prepared. | [L544](renderer/environment.js#L544) |
| `get skyVideo()` | Consultar implementación y consumidores; miembro sky video. | [L545](renderer/environment.js#L545) |
| `setVideoFrameRate(rate)` | Establece video frame rate. | [L546](renderer/environment.js#L546) |
| `setSources(background, lighting)` | Establece sources. | [L547](renderer/environment.js#L547) |
| `releaseIndependentSky()` | Libera o programa retiro de independent sky. | [L560](renderer/environment.js#L560) |
| `updateIndependentSky(prepared)` | on the existing budget path, only on admission/visibility transitions. | [L567](renderer/environment.js#L567) |
| `prepareVideos(encoder, time)` | Prepara videos. | [L590](renderer/environment.js#L590) |
| `finishVideos()` | Consultar implementación y consumidores; miembro finish videos. | [L595](renderer/environment.js#L595) |
| `pauseVideos()` | Pausa videos. | [L596](renderer/environment.js#L596) |
| `async loadHDR(url, {size=32,signal,target='combined'}={})` | Carga hdr. | [L597](renderer/environment.js#L597) |
| `async loadEnvironment(source, {size=32,signal,target='combined'}={})` | follows the existing source/profile/visibility lifecycle. | [L606](renderer/environment.js#L606) |
| `async loadEnvironmentSource(read, signal, target)` | Carga environment source. | [L614](renderer/environment.js#L614) |
| `releaseDirectHDR()` | Libera o programa retiro de direct hdr. | [L624](renderer/environment.js#L624) |
| `configureLightingQuality(preset, manual=IBL_SIZES[1])` | Configura lighting quality. | [L625](renderer/environment.js#L625) |
| `refreshLightingQuality()` | Consultar implementación y consumidores; miembro refresh lighting quality. | [L626](renderer/environment.js#L626) |
| `get skyVisible()` | Consultar implementación y consumidores; miembro sky visible. | [L629](renderer/environment.js#L629) |
| `get hdrSourceCPUBytes()` | Consultar implementación y consumidores; miembro hdr source cpubytes. | [L630](renderer/environment.js#L630) |
| `get iblCPUBytes()` | Consultar implementación y consumidores; miembro ibl cpubytes. | [L631](renderer/environment.js#L631) |
| `get skyView()` | Consultar implementación y consumidores; miembro sky view. | [L632](renderer/environment.js#L632) |
| `get skyFloatView()` | Consultar implementación y consumidores; miembro sky float view. | [L633](renderer/environment.js#L633) |
| `get skyCubeView()` | Consultar implementación y consumidores; miembro sky cube view. | [L634](renderer/environment.js#L634) |
| `get skyDrawable()` | Consultar implementación y consumidores; miembro sky drawable. | [L635](renderer/environment.js#L635) |
| `get backgroundReport()` | Consultar implementación y consumidores; miembro background report. | [L636](renderer/environment.js#L636) |
| `usePreparedHDR(prepared)` | Consultar implementación y consumidores; miembro use prepared hdr. | [L643](renderer/environment.js#L643) |
| `useProcedural()` | Consultar implementación y consumidores; miembro use procedural. | [L649](renderer/environment.js#L649) |
| `discardReloadableSky()` | retain their existing ownership. The IBL is independent of sky residency. | [L652](renderer/environment.js#L652) |
| `updateHDRSky()` | Actualiza hdrsky. | [L657](renderer/environment.js#L657) |
| `discardReloadableIBL()` | Consultar implementación y consumidores; miembro discard reloadable ibl. | [L677](renderer/environment.js#L677) |
| `updateHDRIBL(prepared, size, includeSky=false)` | and no simultaneous bakes when a request is superseded. | [L682](renderer/environment.js#L682) |
| `get iblResidency()` | Consultar implementación y consumidores; miembro ibl residency. | [L715](renderer/environment.js#L715) |
| `setProbes(probes, {baked=false}={})` | Establece probes. | [L720](renderer/environment.js#L720) |
| `stageCube(next, sample, size, prepared, includeProbes=true)` | Consultar implementación y consumidores; miembro stage cube. | [L729](renderer/environment.js#L729) |
| `publishCube(next)` | Consultar implementación y consumidores; miembro publish cube. | [L744](renderer/environment.js#L744) |
| `allocate(sample, size, prepared=null)` | Consultar implementación y consumidores; miembro allocate. | [L748](renderer/environment.js#L748) |
| `uploadHDRIBL(prepared, size)` | the synchronous allocation/upload. Keep the active cube on failure. | [L755](renderer/environment.js#L755) |
| `prepare()` | Prepara el objeto. | [L781](renderer/environment.js#L781) |
| `inspectProbes()` | Inspecciona probes. | [L849](renderer/environment.js#L849) |
| `bindings(sky=false)` | Consultar implementación y consumidores; miembro bindings. | [L850](renderer/environment.js#L850) |


## renderer/gizmos.js

Renderizado WebGPU y subsistemas gráficos. Main; no usar como ciclo de simulación alternativo.

### Gizmos

Herramientas gráficas de edición y selección. El editor envía cambios a la sesión; no modifica el estado de la simulación directamente.

- Fuente: [renderer/gizmos.js:70](renderer/gizmos.js#L70). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `renderer` | `renderer` | [L79](renderer/gizmos.js#L79) |
| `enabled` | `true` | [L79](renderer/gizmos.js#L79) |
| `grid` | `true` | [L79](renderer/gizmos.js#L79) |
| `icons` | `true` | [L79](renderer/gizmos.js#L79) |
| `cursorVisible` | `true` | [L79](renderer/gizmos.js#L79) |
| `mode` | `'translate'` | [L79](renderer/gizmos.js#L79) |
| `space` | `'world'` | [L79](renderer/gizmos.js#L79) |
| `root` | `null` | [L79](renderer/gizmos.js#L79) |
| `cursor` | `null` | [L79](renderer/gizmos.js#L79) |
| `selected` | `null` | [L79](renderer/gizmos.js#L79) |
| `editTarget` | `null` | [L79](renderer/gizmos.js#L79) |
| `editGroup` | `null` | [L79](renderer/gizmos.js#L79) |
| `selectionGroup` | `null` | [L79](renderer/gizmos.js#L79) |
| `pivot` | `'center'` | [L79](renderer/gizmos.js#L79) |
| `hover` | `null` | [L79](renderer/gizmos.js#L79) |
| `drag` | `null` | [L79](renderer/gizmos.js#L79) |
| `data` | `new Float32Array(MAX_VERTICES*STRIDE)` | [L80](renderer/gizmos.js#L80) |
| `count` | `0` | [L80](renderer/gizmos.js#L80) |
| `handles` | `[]` | [L80](renderer/gizmos.js#L80) |
| `targets` | `[]` | [L80](renderer/gizmos.js#L80) |
| `stats` | `{draws:0,vertices:0,uploadedBytes:0,bufferBytes:0}` | [L80](renderer/gizmos.js#L80) |
| `w` | `r.canvas.clientWidth` (actualización) | [L207](renderer/gizmos.js#L207) |
| `h` | `r.canvas.clientHeight` (actualización) | [L207](renderer/gizmos.js#L207) |
| `vp` | `r.vp` (actualización) | [L207](renderer/gizmos.js#L207) |
| `buffer` | `next` (actualización) | [L320](renderer/gizmos.js#L320) |
| `group` | `d.createBindGroup({layout:this.pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:r.depthView}]})` (actualización) | [L321](renderer/gizmos.js#L321) |
| `depthView` | `r.depthView` (actualización) | [L321](renderer/gizmos.js#L321) |
| `pipeline` | `null` (actualización) | [L326](renderer/gizmos.js#L326) |
| `pickFilter` | `null` (actualización) | [L326](renderer/gizmos.js#L326) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `static async create(renderer)` | Crea el objeto. | [L71](renderer/gizmos.js#L71) |
| `constructor(renderer)` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L78](renderer/gizmos.js#L78) |
| `setSelection(actant, group=null, editTarget=null, editGroup=null)` | Establece selection. | [L82](renderer/gizmos.js#L82) |
| `setMode(mode)` | Establece mode. | [L83](renderer/gizmos.js#L83) |
| `setSpace(space)` | Establece space. | [L84](renderer/gizmos.js#L84) |
| `setPivot(pivot)` | Establece pivot. | [L85](renderer/gizmos.js#L85) |
| `vertex(p, color, depth)` | Consultar implementación y consumidores; miembro vertex. | [L86](renderer/gizmos.js#L86) |
| `line(a, b, color, width=1, depth=false)` | Consultar implementación y consumidores; miembro line. | [L87](renderer/gizmos.js#L87) |
| `worldLine(a, b, color, width=1, depth=false)` | Consultar implementación y consumidores; miembro world line. | [L92](renderer/gizmos.js#L92) |
| `screenCircle(p, r, color, width=1, n=20)` | Consultar implementación y consumidores; miembro screen circle. | [L93](renderer/gizmos.js#L93) |
| `drawGrid(eye)` | Dibuja grid. | [L94](renderer/gizmos.js#L94) |
| `drawIcon(e, p)` | Dibuja icon. | [L106](renderer/gizmos.js#L106) |
| `selectionBounds(entities)` | Consultar implementación y consumidores; miembro selection bounds. | [L119](renderer/gizmos.js#L119) |
| `drawSelection(e, bounds)` | Dibuja selection. | [L142](renderer/gizmos.js#L142) |
| `drawHandles(e, bounds)` | Dibuja handles. | [L149](renderer/gizmos.js#L149) |
| `build()` | Construye el objeto. | [L205](renderer/gizmos.js#L205) |
| `hit(x, y)` | Consultar implementación y consumidores; miembro hit. | [L221](renderer/gizmos.js#L221) |
| `pick(x, y)` | Consultar implementación y consumidores; miembro pick. | [L228](renderer/gizmos.js#L228) |
| `begin(x, y)` | Consultar implementación y consumidores; miembro begin. | [L242](renderer/gizmos.js#L242) |
| `move(x, y, snap=false)` | Consultar implementación y consumidores; miembro move. | [L271](renderer/gizmos.js#L271) |
| `moveGroup(d, delta)` | Consultar implementación y consumidores; miembro move group. | [L298](renderer/gizmos.js#L298) |
| `end()` | Consultar implementación y consumidores; miembro end. | [L315](renderer/gizmos.js#L315) |
| `cancel()` | Cancela el objeto. | [L316](renderer/gizmos.js#L316) |
| `encode(encoder, output)` | Consultar implementación y consumidores; miembro encode. | [L317](renderer/gizmos.js#L317) |
| `dispose()` | Finaliza y libera recursos de el objeto. | [L326](renderer/gizmos.js#L326) |


## renderer/graph.js

Renderizado WebGPU y subsistemas gráficos. Main; no usar como ciclo de simulación alternativo.

### RenderGraph

Clase del módulo graph.js; Renderizado WebGPU y subsistemas gráficos. Main; no usar como ciclo de simulación alternativo.

- Fuente: [renderer/graph.js:1](renderer/graph.js#L1). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `passes` | `new Map()` | [L3](renderer/graph.js#L3) |
| `order` | `[]` | [L4](renderer/graph.js#L4) |
| `dirty` | `true` | [L5](renderer/graph.js#L5) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor()` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L2](renderer/graph.js#L2) |
| `add(name, { after = [], run, enabled = () => true })` | Añade el objeto. | [L7](renderer/graph.js#L7) |
| `compile()` | Consultar implementación y consumidores; miembro compile. | [L14](renderer/graph.js#L14) |
| `execute(ctx)` | Consultar implementación y consumidores; miembro execute. | [L37](renderer/graph.js#L37) |


## renderer/impostors.js

Renderizado WebGPU y subsistemas gráficos. Main; no usar como ciclo de simulación alternativo.

### ImpostorManager

Clase del módulo impostors.js; Renderizado WebGPU y subsistemas gráficos. Main; no usar como ciclo de simulación alternativo.

- Fuente: [renderer/impostors.js:39](renderer/impostors.js#L39). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `r` | `r` | [L40](renderer/impostors.js#L40) |
| `_enabled` | `true` | [L40](renderer/impostors.js#L40) |
| `auto` | `true` | [L40](renderer/impostors.js#L40) |
| `threshold` | `null` | [L40](renderer/impostors.js#L40) |
| `minInstances` | `2` | [L40](renderer/impostors.js#L40) |
| `minTriangles` | `64` | [L40](renderer/impostors.js#L40) |
| `budgetBytes` | `16*1024*1024` | [L40](renderer/impostors.js#L40) |
| `jobsPerFrame` | `1` | [L40](renderer/impostors.js#L40) |
| `pages` | `[]` | [L40](renderer/impostors.js#L40) |
| `records` | `new Map()` | [L40](renderer/impostors.js#L40) |
| `pending` | `new Map()` | [L40](renderer/impostors.js#L40) |
| `failed` | `new Set()` | [L40](renderer/impostors.js#L40) |
| `revision` | `-1` | [L40](renderer/impostors.js#L40) |
| `baked` | `0` | [L40](renderer/impostors.js#L40) |
| `error` | `null` | [L40](renderer/impostors.js#L40) |
| `baker` | `await createVertexVariants(this.r,{layout:d.createPipelineLayout({bindGroupLayouts:[d.createBindGroupLayout({entries:[{binding:0,visibility:GPUShaderStage.VERTEX,buffer:{type:…` (actualización) | [L43](renderer/impostors.js#L43) |
| `mip` | `await d.createRenderPipelineAsync({layout:'auto',vertex:{module:b,entryPoint:'vs'},fragment:{module:b,entryPoint:'fs',targets}})` (actualización) | [L43](renderer/impostors.js#L43) |
| `scratch` | `{textures,depth,matrices,bytes:bytes*4+384}` (actualización) | [L49](renderer/impostors.js#L49) |
| `proxy` | `this.r.createMesh({vertices:new Float32Array([-1,-1,0,0,0,1,0,0, 1,-1,0,0,0,1,1,0, 1,1,0,0,0,1,1,1, -1,1,0,0,0,1,0,1]),indices:new Uint16Array([0,1,2,0,2,3]),radius:Math.SQRT2…` (actualización) | [L50](renderer/impostors.js#L50) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(r)` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L40](renderer/impostors.js#L40) |
| `get enabled()` | Consultar implementación y consumidores; miembro enabled. | [L41](renderer/impostors.js#L41) |
| `set enabled(value)` | Consultar implementación y consumidores; miembro enabled. | [L42](renderer/impostors.js#L42) |
| `async init(module)` | Consultar implementación y consumidores; miembro init. | [L43](renderer/impostors.js#L43) |
| `key(mesh, material)` | Consultar implementación y consumidores; miembro key. | [L44](renderer/impostors.js#L44) |
| `request(mesh, material)` | Solicita el objeto. | [L45](renderer/impostors.js#L45) |
| `discover()` | Consultar implementación y consumidores; miembro discover. | [L46](renderer/impostors.js#L46) |
| `createPage()` | Crea page. | [L47](renderer/impostors.js#L47) |
| `getSlot()` | Consulta slot. | [L48](renderer/impostors.js#L48) |
| `createScratch()` | Crea scratch. | [L49](renderer/impostors.js#L49) |
| `quad()` | Consultar implementación y consumidores; miembro quad. | [L50](renderer/impostors.js#L50) |
| `bake(job, slotInfo)` | Consultar implementación y consumidores; miembro bake. | [L51](renderer/impostors.js#L51) |
| `tick()` | Consultar implementación y consumidores; miembro tick. | [L57](renderer/impostors.js#L57) |
| `spec(b)` | Consultar implementación y consumidores; miembro spec. | [L58](renderer/impostors.js#L58) |
| `invalidate(material)` | Consultar implementación y consumidores; miembro invalidate. | [L59](renderer/impostors.js#L59) |
| `releaseScratch()` | Libera o programa retiro de scratch. | [L60](renderer/impostors.js#L60) |
| `clear()` | Limpia el objeto. | [L61](renderer/impostors.js#L61) |
| `stats()` | Consultar implementación y consumidores; miembro stats. | [L62](renderer/impostors.js#L62) |


## renderer/lod.js

Renderizado WebGPU y subsistemas gráficos. Main; no usar como ciclo de simulación alternativo.

### LODManager

Clase del módulo lod.js; Renderizado WebGPU y subsistemas gráficos. Main; no usar como ciclo de simulación alternativo.

- Fuente: [renderer/lod.js:43](renderer/lod.js#L43). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `r` | `renderer` | [L44](renderer/lod.js#L44) |
| `enabled` | `true` | [L44](renderer/lod.js#L44) |
| `cache` | `true` | [L44](renderer/lod.js#L44) |
| `cachedBatches` | `0` | [L44](renderer/lod.js#L44) |
| `drawnBatches` | `0` | [L44](renderer/lod.js#L44) |
| `dispatches` | `0` | [L44](renderer/lod.js#L44) |
| `drawCalls` | `0` | [L44](renderer/lod.js#L44) |
| `cachedCamera` | `new Float32Array(44)` | [L44](renderer/lod.js#L44) |
| `cacheFrame` | `-1` | [L44](renderer/lod.js#L44) |
| `submittedFrame` | `-1` | [L44](renderer/lod.js#L44) |
| `debug` | `false` | [L44](renderer/lod.js#L44) |
| `profile` | `'balanced'` | [L44](renderer/lod.js#L44) |
| `mode` | `'auto'` | [L44](renderer/lod.js#L44) |
| `manualThresholds` | `[100,35,12]` | [L44](renderer/lod.js#L44) |
| `manualImpostor` | `12` | [L44](renderer/lod.js#L44) |
| `policyRevision` | `0` | [L44](renderer/lod.js#L44) |
| `computeLayout` | `d.createPipelineLayout({bindGroupLayouts:[d.createBindGroupLayout({entries:types.map((type,binding)=>({binding,visibility:GPUShaderStage.COMPUTE,buffer:{type}}))})]})` (actualización) | [L46](renderer/lod.js#L46) |
| `pipeline` | `await d.createComputePipelineAsync({layout:this.computeLayout,compute:{module:await module(shader,'GPU LOD'),entryPoint:'main'}})` (actualización) | [L47](renderer/lod.js#L47) |
| `debugBuffers` | `LOD_COLORS.map((c,i)=>this.r.resources.buffer('LOD debug '+i,16,GPUBufferUsage.UNIFORM\|GPUBufferUsage.COPY_DST,new Float32Array(c)))` (actualización) | [L48](renderer/lod.js#L48) |
| `cachedCulling` | `r.culling` (actualización) | [L112](renderer/lod.js#L112) |
| `cachedOrdered` | `r.stableVisibility?this.orderedPipeline:null` (actualización) | [L112](renderer/lod.js#L112) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(renderer)` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L44](renderer/lod.js#L44) |
| `async init(module)` | Consultar implementación y consumidores; miembro init. | [L45](renderer/lod.js#L45) |
| `async prepareOrdered(module)` | Prepara ordered. | [L50](renderer/lod.js#L50) |
| `configure({mode=this.mode,profile=this.profile,thresholds=this.manualThresholds,impostor=this.manualImpostor}={})` | Configura el objeto. | [L51](renderer/lod.js#L51) |
| `effectiveThresholds(spec)` | Consultar implementación y consumidores; miembro effective thresholds. | [L55](renderer/lod.js#L55) |
| `describe(mesh, {radius=mesh.radius,height=this.r.height,fov=60}={})` | Consultar implementación y consumidores; miembro describe. | [L56](renderer/lod.js#L56) |
| `renderGroup(b, visible=buf(b.visible), debugIndex=0)` | Renderiza group. | [L59](renderer/lod.js#L59) |
| `set(mesh, levels, thresholds)` | Establece el objeto. | [L61](renderer/lod.js#L61) |
| `setDistances(mesh, levels, distances, {impostorDistance=null}={})` | Establece distances. | [L66](renderer/lod.js#L66) |
| `release(b)` | Libera o programa retiro de el objeto. | [L71](renderer/lod.js#L71) |
| `prepare()` | Prepara el objeto. | [L72](renderer/lod.js#L72) |
| `render(encoder)` | Renderiza el objeto. | [L97](renderer/lod.js#L97) |
| `submitted()` | Consultar implementación y consumidores; miembro submitted. | [L124](renderer/lod.js#L124) |
| `draw(pass, b, base, current)` | Dibuja el objeto. | [L125](renderer/lod.js#L125) |


## renderer/occlusion.js

Renderizado WebGPU y subsistemas gráficos. Main; no usar como ciclo de simulación alternativo.

### OcclusionManager

Clase del módulo occlusion.js; Renderizado WebGPU y subsistemas gráficos. Main; no usar como ciclo de simulación alternativo.

- Fuente: [renderer/occlusion.js:37](renderer/occlusion.js#L37). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `r` | `renderer` | [L39](renderer/occlusion.js#L39) |
| `device` | `renderer.device` | [L39](renderer/occlusion.js#L39) |
| `resources` | `renderer.resources` | [L39](renderer/occlusion.js#L39) |
| `enabled` | `true` | [L40](renderer/occlusion.js#L40) |
| `bias` | `.0002` | [L40](renderer/occlusion.js#L40) |
| `active` | `false` | [L40](renderer/occlusion.js#L40) |
| `generation` | `0` | [L40](renderer/occlusion.js#L40) |
| `cache` | `true` | [L40](renderer/occlusion.js#L40) |
| `valid` | `false` | [L40](renderer/occlusion.js#L40) |
| `dirty` | `false` | [L40](renderer/occlusion.js#L40) |
| `cachedVP` | `new Float32Array(16)` | [L40](renderer/occlusion.js#L40) |
| `data` | `new ArrayBuffer(16)` | [L41](renderer/occlusion.js#L41) |
| `u` | `new Uint32Array(this.data)` | [L41](renderer/occlusion.js#L41) |
| `f` | `new Float32Array(this.data)` | [L41](renderer/occlusion.js#L41) |
| `drawCalls` | `0` | [L42](renderer/occlusion.js#L42) |
| `dispatches` | `0` | [L42](renderer/occlusion.js#L42) |
| `occluderCount` | `0` | [L42](renderer/occlusion.js#L42) |
| `filterLayout` | `layout(vis)` (actualización) | [L54](renderer/occlusion.js#L54) |
| `texture` | `null` (actualización) | [L61](renderer/occlusion.js#L61) |
| `uniform` | `null` (actualización) | [L61](renderer/occlusion.js#L61) |
| `groups` | `null` (actualización) | [L61](renderer/occlusion.js#L61) |
| `layout` | `null` (actualización) | [L61](renderer/occlusion.js#L61) |
| `depth` | `null` (actualización) | [L61](renderer/occlusion.js#L61) |
| `view` | `null` (actualización) | [L61](renderer/occlusion.js#L61) |
| `cachedRevision` | `this.r.occluderRevision` (actualización) | [L109](renderer/occlusion.js#L109) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(renderer)` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L38](renderer/occlusion.js#L38) |
| `async init(cullingModule, compile)` | Consultar implementación y consumidores; miembro init. | [L44](renderer/occlusion.js#L44) |
| `release()` | Libera o programa retiro de el objeto. | [L60](renderer/occlusion.js#L60) |
| `prepare()` | Prepara el objeto. | [L63](renderer/occlusion.js#L63) |
| `resetBatch(b)` | Reinicia batch. | [L85](renderer/occlusion.js#L85) |
| `groupsFor(b)` | Consultar implementación y consumidores; miembro groups for. | [L86](renderer/occlusion.js#L86) |
| `renderDepth(encoder)` | Renderiza depth. | [L91](renderer/occlusion.js#L91) |
| `build(encoder)` | Construye el objeto. | [L103](renderer/occlusion.js#L103) |
| `submitted()` | Consultar implementación y consumidores; miembro submitted. | [L111](renderer/occlusion.js#L111) |
| `stats()` | Consultar implementación y consumidores; miembro stats. | [L112](renderer/occlusion.js#L112) |


## renderer/particles.js

Renderizado WebGPU y subsistemas gráficos. Main; no usar como ciclo de simulación alternativo.

### ParticleSystem

Clase del módulo particles.js; Renderizado WebGPU y subsistemas gráficos. Main; no usar como ciclo de simulación alternativo.

- Fuente: [renderer/particles.js:94](renderer/particles.js#L94). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `r` | `renderer` | [L95](renderer/particles.js#L95) |
| `records` | `new Map()` | [L95](renderer/particles.js#L95) |
| `active` | `[]` | [L95](renderer/particles.js#L95) |
| `maxParticles` | `null` | [L95](renderer/particles.js#L95) |
| `maxScreenCoverage` | `null` | [L95](renderer/particles.js#L95) |
| `maxScreenSize` | `null` | [L95](renderer/particles.js#L95) |
| `stats` | `{particleEmitters:0,particleInstances:0,particleDraws:0,particleCulledEmitters:0,particleBudgetClipped:0,particleBytes:0,particleUploadBytes:0,particleLODClipped:0,particleWin…` | [L95](renderer/particles.js#L95) |
| `initializing` | `(async()=>{ const d=this.r.device,m=d.createShaderModule({label:'Procedural particles',code:particleWGSL}); const info=await m.getCompilationInfo(),errors=info.messages.filter…` (actualización) | [L98](renderer/particles.js#L98) |
| `pipeline` | `p` (actualización) | [L102](renderer/particles.js#L102) |
| `rain` | `particleSettings({count:0,lifetime:2,size:.18,velocity:[0,-10,0],spread:RAIN_SPREAD,acceleration:[0,0,0],color:[.65,.75,.85,.36],seed:843,windResponse:.35,particleLOD:false,wi…` (actualización) | [L115](renderer/particles.js#L115) |
| `snow` | `particleSettings({count:0,lifetime:10,size:.045,velocity:[0,-2,0],spread:RAIN_SPREAD,acceleration:[0,0,0],color:[.85,.9,1,.5],seed:845,windResponse:.65,particleLOD:false,windL…` (actualización) | [L119](renderer/particles.js#L119) |
| `splash` | `particleSettings({count:0,lifetime:.2,size:.025,velocity:[0,1,0],spread:[SPLASH_RADIUS,0,SPLASH_RADIUS],acceleration:[0,-10,0],color:[.65,.75,.85,.45],seed:844,particleLOD:fal…` (actualización) | [L123](renderer/particles.js#L123) |
| `rainShelterTime` | `time` (actualización) | [L136](renderer/particles.js#L136) |
| `rainSheltered` | `this.physics.raycastAll(r.cameraF.subarray(16,19),[0,1,0],{maxDistance:2*RAIN_SPREAD[1]}).some(staticHit)` (actualización) | [L137](renderer/particles.js#L137) |
| `splashTime` | `time` (actualización) | [L147](renderer/particles.js#L147) |
| `splashPoint` | `hit?.normal[1]>=.99?hit.point.map((v,i)=>v+worldOrigin[i]):null` (actualización) | [L149](renderer/particles.js#L149) |
| `rainError` | `null` (actualización) | [L153](renderer/particles.js#L153) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(renderer)` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L95](renderer/particles.js#L95) |
| `async init()` | Consultar implementación y consumidores; miembro init. | [L96](renderer/particles.js#L96) |
| `async create(actant, options={})` | Crea el objeto. | [L106](renderer/particles.js#L106) |
| `emitters(rainCount, splashCount, snowCount)` | Consultar implementación y consumidores; miembro emitters. | [L112](renderer/particles.js#L112) |
| `prepare(time)` | Prepara el objeto. | [L127](renderer/particles.js#L127) |
| `draw(pass)` | Dibuja el objeto. | [L214](renderer/particles.js#L214) |
| `dispose()` | Finaliza y libera recursos de el objeto. | [L215](renderer/particles.js#L215) |


## renderer/postprocessing.js

Renderizado WebGPU y subsistemas gráficos. Main; no usar como ciclo de simulación alternativo.

### PostProcessing

Clase del módulo postprocessing.js; Renderizado WebGPU y subsistemas gráficos. Main; no usar como ciclo de simulación alternativo.

- Fuente: [renderer/postprocessing.js:22](renderer/postprocessing.js#L22). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `r` | `renderer` | [L23](renderer/postprocessing.js#L23) |
| `device` | `renderer.device` | [L23](renderer/postprocessing.js#L23) |
| `resources` | `renderer.resources` | [L23](renderer/postprocessing.js#L23) |
| `enabled` | `true` | [L23](renderer/postprocessing.js#L23) |
| `ao` | `{enabled:false,mode:'ssao',quality:'low',radius:1,strength:.65}` | [L24](renderer/postprocessing.js#L24) |
| `volumeAuthored` | `volumeDefaults` | [L25](renderer/postprocessing.js#L25) |
| `volume` | `volumeQuality(volumeDefaults,renderer.resourcePolicy)` | [L25](renderer/postprocessing.js#L25) |
| `volumeData` | `new ArrayBuffer(VOLUME_BYTES)` | [L25](renderer/postprocessing.js#L25) |
| `gi` | `Object.fromEntries(Object.entries(giFields).map(([key,d])=>[key,d.value]))` | [L26](renderer/postprocessing.js#L26) |
| `bloom` | `{enabled:false,mode:'classic',threshold:1,intensity:.18,quality:'low'}` | [L27](renderer/postprocessing.js#L27) |
| `streak` | `{enabled:false,intensity:.16,length:5,quality:'low',threshold:1.2}` | [L28](renderer/postprocessing.js#L28) |
| `flare` | `{enabled:false,hdr:true,intensity:.75}` | [L29](renderer/postprocessing.js#L29) |
| `vignette` | `{enabled:false,intensity:.2}` | [L30](renderer/postprocessing.js#L30) |
| `autoExposure` | `{enabled:false}` | [L30](renderer/postprocessing.js#L30) |
| `grading` | `{enabled:false}` | [L30](renderer/postprocessing.js#L30) |
| `aa` | `{enabled:false}` | [L30](renderer/postprocessing.js#L30) |
| `sharpen` | `{enabled:false}` | [L30](renderer/postprocessing.js#L30) |
| `lut` | `new ColorLUT(this.device,this.resources)` | [L30](renderer/postprocessing.js#L30) |
| `lastAdaptTime` | `null` | [L30](renderer/postprocessing.js#L30) |
| `lastAdaptCamera` | `null` | [L30](renderer/postprocessing.js#L30) |
| `debug` | `'none'` | [L30](renderer/postprocessing.js#L30) |
| `targets` | `new Map()` | [L30](renderer/postprocessing.js#L30) |
| `groups` | `{}` | [L30](renderer/postprocessing.js#L30) |
| `flags` | `0` | [L30](renderer/postprocessing.js#L30) |
| `drawCalls` | `0` | [L30](renderer/postprocessing.js#L30) |
| `available` | `false` | [L31](renderer/postprocessing.js#L31) |
| `postBytes` | `0` | [L31](renderer/postprocessing.js#L31) |
| `lastUniform` | `null` | [L31](renderer/postprocessing.js#L31) |
| `data` | `new ArrayBuffer(POST_UNIFORM_BYTES)` | [L31](renderer/postprocessing.js#L31) |
| `f` | `new Float32Array(this.data)` | [L31](renderer/postprocessing.js#L31) |
| `u` | `new Uint32Array(this.data)` | [L31](renderer/postprocessing.js#L31) |
| `compileModule` | `module` (actualización) | [L40](renderer/postprocessing.js#L40) |
| `buffer` | `r.buffer('post uniforms',POST_UNIFORM_BYTES,GPUBufferUsage.UNIFORM\|GPUBufferUsage.COPY_DST)` (actualización) | [L40](renderer/postprocessing.js#L40) |
| `sampler` | `d.createSampler({magFilter:'linear',minFilter:'linear'})` (actualización) | [L40](renderer/postprocessing.js#L40) |
| `basePipeline` | `await pipeline(await module(basePostWGSL,'Base HDR tone mapping'),'fs',this.r.format)` (actualización) | [L42](renderer/postprocessing.js#L42) |
| `adaptPipeline` | `await d.createComputePipelineAsync({layout:'auto',compute:{module:adaptation,entryPoint:'adapt'}})` (actualización) | [L47](renderer/postprocessing.js#L47) |
| `error` | `error?String(error.message??error):null` (actualización) | [L50](renderer/postprocessing.js#L50) |
| `eye` | `r.buffer('post exposure state',16,GPUBufferUsage.STORAGE\|GPUBufferUsage.COPY_DST\|GPUBufferUsage.COPY_SRC,new Float32Array([1,1,.18,0]))` (actualización) | [L52](renderer/postprocessing.js#L52) |
| `black` | `r.texture('post fallback',{size:[1,1],format:'rgba16float',usage:GPUTextureUsage.TEXTURE_BINDING\|GPUTextureUsage.COPY_DST},8)` (actualización) | [L53](renderer/postprocessing.js#L53) |
| `blackView` | `this.black.createView()` (actualización) | [L53](renderer/postprocessing.js#L53) |
| `giPipeline` | `await pipeline(await module(giWGSL,'Screen-space diffuse GI'))` (actualización) | [L56](renderer/postprocessing.js#L56) |
| `giSupported` | `!giError` (actualización) | [L58](renderer/postprocessing.js#L58) |
| `giError` | `giError?String(giError.message??giError):null` (actualización) | [L58](renderer/postprocessing.js#L58) |
| `volumePipeline` | `await pipeline(await module(volumeWGSL,'Volumetric lighting'))` (actualización) | [L61](renderer/postprocessing.js#L61) |
| `volumeSupported` | `!volumeError` (actualización) | [L63](renderer/postprocessing.js#L63) |
| `volumeError` | `volumeError?String(volumeError.message??volumeError):null` (actualización) | [L63](renderer/postprocessing.js#L63) |
| `screenPipeline` | `await pipeline(await module(screenWGSL,'Spatial AA and sharpening'),'fs',this.r.format)` (actualización) | [L67](renderer/postprocessing.js#L67) |
| `screenSupported` | `!screenError` (actualización) | [L69](renderer/postprocessing.js#L69) |
| `screenError` | `screenError?String(screenError.message??screenError):null` (actualización) | [L69](renderer/postprocessing.js#L69) |
| `dirty` | `true` (actualización) | [L75](renderer/postprocessing.js#L75) |
| `giBudgetDenied` | `!!(giRequested&&this.resources.bytes+giAdditional>(r.resourcePolicy?.plan.trackedTarget??Infinity))` (actualización) | [L97](renderer/postprocessing.js#L97) |
| `volumeBudgetDenied` | `!!(volumeRequested&&this.resources.bytes+volumeAdditional+(gi?giAdditional:0)>(r.resourcePolicy?.plan.trackedTarget??Infinity))` (actualización) | [L102](renderer/postprocessing.js#L102) |
| `volumeBuffer` | `this.resources.buffer('volume uniforms',VOLUME_BYTES,GPUBufferUsage.UNIFORM\|GPUBufferUsage.COPY_DST)` (actualización) | [L104](renderer/postprocessing.js#L104) |
| `dispatches` | `0` (actualización) | [L114](renderer/postprocessing.js#L114) |
| `depthNeeded` | `!!(ao\|\|source\|\|gi\|\|volume)` (actualización) | [L115](renderer/postprocessing.js#L115) |
| `resourceKey` | `resourceKey` (actualización) | [L118](renderer/postprocessing.js#L118) |
| `exactTexelActive` | `this.exactTexel!==false&&sameSize&&!(this.flags&COMPOSE_FLAGS)` (actualización) | [L130](renderer/postprocessing.js#L130) |
| `depthView` | `r.depthView` (actualización) | [L148](renderer/postprocessing.js#L148) |
| `hdrView` | `r.hdrView` (actualización) | [L148](renderer/postprocessing.js#L148) |
| `boundFlags` | `this.flags` (actualización) | [L148](renderer/postprocessing.js#L148) |
| `lutView` | `lut?.view` (actualización) | [L148](renderer/postprocessing.js#L148) |
| `volumeShadowView` | `r.shadows.arrayView` (actualización) | [L153](renderer/postprocessing.js#L153) |
| `volumeLightBuffer` | `r.lightBuffer` (actualización) | [L153](renderer/postprocessing.js#L153) |
| `lutAuditPipeline` | `await d.createRenderPipelineAsync({layout:'auto',vertex:{module,entryPoint:'vs'},fragment:{module,entryPoint:'fs',targets:[{format:'rgba16float'}]},primitive:{topology:'triang…` (actualización) | [L230](renderer/postprocessing.js#L230) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(renderer)` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L23](renderer/postprocessing.js#L23) |
| `preset(name, effect=null)` | Consultar implementación y consumidores; miembro preset. | [L33](renderer/postprocessing.js#L33) |
| `configureGI(settings)` | Configura gi. | [L34](renderer/postprocessing.js#L34) |
| `refreshGI()` | Consultar implementación y consumidores; miembro refresh gi. | [L35](renderer/postprocessing.js#L35) |
| `configureVolume(settings)` | Configura volume. | [L36](renderer/postprocessing.js#L36) |
| `refreshVolume()` | Consultar implementación y consumidores; miembro refresh volume. | [L37](renderer/postprocessing.js#L37) |
| `refreshPresets()` | Consultar implementación y consumidores; miembro refresh presets. | [L38](renderer/postprocessing.js#L38) |
| `async init(module)` | Consultar implementación y consumidores; miembro init. | [L39](renderer/postprocessing.js#L39) |
| `target(name, w, h, format='rgba16float')` | Consultar implementación y consumidores; miembro target. | [L72](renderer/postprocessing.js#L72) |
| `chooseFlare(camera)` | Consultar implementación y consumidores; miembro choose flare. | [L77](renderer/postprocessing.js#L77) |
| `prepare(camera, timing=null, target=null)` | Prepara el objeto. | [L91](renderer/postprocessing.js#L91) |
| `get hasPasses()` | Comprueba passes. | [L164](renderer/postprocessing.js#L164) |
| `pass(encoder, label, pipeline, group, view)` | Consultar implementación y consumidores; miembro pass. | [L165](renderer/postprocessing.js#L165) |
| `render(encoder)` | Renderiza el objeto. | [L166](renderer/postprocessing.js#L166) |
| `present(encoder, outputView=null)` | Consultar implementación y consumidores; miembro present. | [L176](renderer/postprocessing.js#L176) |
| `stats()` | Consultar implementación y consumidores; miembro stats. | [L182](renderer/postprocessing.js#L182) |
| `async readExposure()` | Lee exposure. | [L183](renderer/postprocessing.js#L183) |
| `async auditScreen()` | Synthetic screen-space audit, independent of the live camera and uniforms. | [L185](renderer/postprocessing.js#L185) |
| `async auditLUT()` | Isolated GPU check using the same LUT lookup as composition, including trilinear interpolation. | [L219](renderer/postprocessing.js#L219) |
| `async auditStreakImpulse()` | Isolated 65x9 impulse. Uses the actual pipelines, no changes to live scene or targets. | [L240](renderer/postprocessing.js#L240) |
| `async readTarget(name)` | Lee target. | [L260](renderer/postprocessing.js#L260) |
| `async readTextureTarget(t)` | Lee texture target. | [L261](renderer/postprocessing.js#L261) |


## renderer/renderer.js

Renderizado WebGPU y subsistemas gráficos. Main; no usar como ciclo de simulación alternativo.

### Renderer

Propietario del pipeline WebGPU, materiales, geometría y pases; no controla el tiempo de gameplay.

- Fuente: [renderer/renderer.js:89](renderer/renderer.js#L89). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `device` | `device` | [L91](renderer/renderer.js#L91) |
| `canvas` | `canvas` | [L92](renderer/renderer.js#L92) |
| `world` | `world` | [L93](renderer/renderer.js#L93) |
| `resources` | `new Resources(device)` | [L94](renderer/renderer.js#L94) |
| `resourcePolicy` | `new ResourcePolicy(this.resources,memoryHint)` | [L95](renderer/renderer.js#L95) |
| `profiler` | `new GPUProfiler(device,this.resources)` | [L96](renderer/renderer.js#L96) |
| `cpuProfiler` | `new CPUFrameProfiler()` | [L97](renderer/renderer.js#L97) |
| `skinning` | `new SkinningManager(this)` | [L98](renderer/renderer.js#L98) |
| `particles` | `new ParticleSystem(this)` | [L99](renderer/renderer.js#L99) |
| `context` | `canvas.getContext('webgpu')` | [L100](renderer/renderer.js#L100) |
| `format` | `navigator.gpu.getPreferredCanvasFormat()` | [L103](renderer/renderer.js#L103) |
| `batches` | `new Map()` | [L105](renderer/renderer.js#L105) |
| `_bakingLights` | `lightmappingFields.bakingLights.value` | [L106](renderer/renderer.js#L106) |
| `transparentBatchingEnabled` | `true` | [L107](renderer/renderer.js#L107) |
| `transparentOrder` | `new TransparentOrder()` | [L108](renderer/renderer.js#L108) |
| `meshes` | `new Set()` | [L109](renderer/renderer.js#L109) |
| `vertexVariants` | `new Map()` | [L110](renderer/renderer.js#L110) |
| `materials` | `new Set()` | [L111](renderer/renderer.js#L111) |
| `textureManager` | `new TextureManager(device,this.resources,h=>this.refreshTexture(h))` | [L112](renderer/renderer.js#L112) |
| `textureStreamingEnabled` | `false` | [L114](renderer/renderer.js#L114) |
| `textureStreamingTime` | `-Infinity` | [L114](renderer/renderer.js#L114) |
| `textureStreamingScan` | `null` | [L114](renderer/renderer.js#L114) |
| `materialStreamingEnabled` | `false` | [L115](renderer/renderer.js#L115) |
| `textureIdleSince` | `null` | [L115](renderer/renderer.js#L115) |
| `nextId` | `1` | [L116](renderer/renderer.js#L116) |
| `lodJobs` | `new LODJobs()` | [L117](renderer/renderer.js#L117) |
| `disposed` | `false` | [L118](renderer/renderer.js#L118) |
| `resolutionScale` | `1` | [L119](renderer/renderer.js#L119) |
| `pixelRatio` | `Math.min(devicePixelRatio \|\| 1, 2)` | [L120](renderer/renderer.js#L120) |
| `culling` | `true` | [L121](renderer/renderer.js#L121) |
| `stableVisibility` | `stableVisibility !== false` | [L122](renderer/renderer.js#L122) |
| `lightCulling` | `true` | [L123](renderer/renderer.js#L123) |
| `geometryMetricsInterval` | `0` | [L124](renderer/renderer.js#L124) |
| `geometryMetrics` | `null` | [L125](renderer/renderer.js#L125) |
| `geometrySampleTime` | `-Infinity` | [L126](renderer/renderer.js#L126) |
| `geometryPending` | `null` | [L127](renderer/renderer.js#L127) |
| `captureGeometry` | `false` | [L128](renderer/renderer.js#L128) |
| `renderSerial` | `0` | [L129](renderer/renderer.js#L129) |
| `tonemap` | `renderingFields.tonemap.value` | [L130](renderer/renderer.js#L130) |
| `exposure` | `renderingFields.exposure.value` | [L131](renderer/renderer.js#L131) |
| `fog` | `{enabled:false,...fogPreset()}` | [L132](renderer/renderer.js#L132) |
| `clearColor` | `backgroundFields.color.value.slice()` | [L133](renderer/renderer.js#L133) |
| `stats` | `{}` | [L134](renderer/renderer.js#L134) |
| `view` | `new Float32Array(16)` | [L135](renderer/renderer.js#L135) |
| `proj` | `new Float32Array(16)` | [L136](renderer/renderer.js#L136) |
| `vp` | `new Float32Array(16)` | [L137](renderer/renderer.js#L137) |
| `cameraData` | `new ArrayBuffer(CAMERA_BYTES)` | [L138](renderer/renderer.js#L138) |
| `cameraF` | `new Float32Array(this.cameraData)` | [L139](renderer/renderer.js#L139) |
| `cameraU` | `new Uint32Array(this.cameraData)` | [L140](renderer/renderer.js#L140) |
| `lightData` | `new Float32Array(INITIAL_LIGHTS * 16)` | [L141](renderer/renderer.js#L141) |
| `lightUploadedCount` | `0` | [L142](renderer/renderer.js#L142) |
| `maxLocalLights` | `4096` | [L143](renderer/renderer.js#L143) |
| `revision` | `-1` | [L144](renderer/renderer.js#L144) |
| `instanceStride` | `STRIDE` | [L145](renderer/renderer.js#L145) |
| `casterRevision` | `0` | [L146](renderer/renderer.js#L146) |
| `occluderRevision` | `0` | [L147](renderer/renderer.js#L147) |
| `width` | `0` | [L148](renderer/renderer.js#L148) |
| `height` | `0` | [L149](renderer/renderer.js#L149) |
| `cameraBuffer` | `r.buffer('camera', CAMERA_BYTES, u.UNIFORM \| u.COPY_DST)` (actualización) | [L158](renderer/renderer.js#L158) |
| `lightBuffer` | `r.buffer('lights', this.lightData.byteLength, u.STORAGE \| u.COPY_DST)` (actualización) | [L159](renderer/renderer.js#L159) |
| `sampler` | `d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', maxAnisotropy: 4 })` (actualización) | [L160](renderer/renderer.js#L160) |
| `white` | `this.createTexture(1, 1, new Uint8Array([255, 255, 255, 255]), {pinned:true})` (actualización) | [L161](renderer/renderer.js#L161) |
| `whiteLinear` | `this.createTexture(1, 1, new Uint8Array([255,255,255,255]), {colorSpace:'linear',pinned:true})` (actualización) | [L162](renderer/renderer.js#L162) |
| `compileModule` | `module` (actualización) | [L171](renderer/renderer.js#L171) |
| `visibilityLayout` | `d.createPipelineLayout({bindGroupLayouts:[d.createBindGroupLayout({entries:types.map((type,binding)=>({binding,visibility:GPUShaderStage.COMPUTE,buffer:{type}}))})]})` (actualización) | [L173](renderer/renderer.js#L173) |
| `pbrDescriptor` | `descriptor` (actualización) | [L185](renderer/renderer.js#L185) |
| `pbrBlend` | `blend` (actualización) | [L185](renderer/renderer.js#L185) |
| `customPipelines` | `new Map()` (actualización) | [L185](renderer/renderer.js#L185) |
| `environment` | `new EnvironmentManager(this)` (actualización) | [L222](renderer/renderer.js#L222) |
| `clusters` | `new ClusterManager(this)` (actualización) | [L223](renderer/renderer.js#L223) |
| `skyPipeline` | `await d.createRenderPipelineAsync({ layout:'auto', vertex:{module:skyModule,entryPoint:'vs'}, fragment:{module:skyModule,entryPoint:'fs',targets:[{format:'rgba16float'}]}, dep…` (actualización) | [L226](renderer/renderer.js#L226) |
| `shadows` | `new ShadowManager(this)` (actualización) | [L233](renderer/renderer.js#L233) |
| `occlusion` | `new OcclusionManager(this)` (actualización) | [L234](renderer/renderer.js#L234) |
| `lod` | `new LODManager(this)` (actualización) | [L235](renderer/renderer.js#L235) |
| `impostors` | `new ImpostorManager(this)` (actualización) | [L237](renderer/renderer.js#L237) |
| `postprocessing` | `new PostProcessing(this)` (actualización) | [L242](renderer/renderer.js#L242) |
| `graph` | `new RenderGraph().add('skinning',{enabled:()=>this.skinning.pending.length>0,run:ctx=>this.skinning.render(ctx.encoder)}).add('shadows',{after:['skinning'],run:ctx=>this.shado…` (actualización) | [L244](renderer/renderer.js#L244) |
| `directBake` | `null` (actualización) | [L307](renderer/renderer.js#L307) |
| `irradianceSampler` | `d.createSampler({magFilter:"linear",minFilter:"linear",mipmapFilter:"nearest",addressModeU:"clamp-to-edge",addressModeV:"clamp-to-edge",maxAnisotropy:1})` (actualización) | [L335](renderer/renderer.js#L335) |
| `hdr` | `this.resources.texture('HDR color', { size: [iw, ih], format: 'rgba16float', usage: usage.RENDER_ATTACHMENT \| usage.TEXTURE_BINDING \| usage.COPY_SRC }, iw * ih * 8)` (actualización) | [L697](renderer/renderer.js#L697) |
| `depth` | `this.resources.texture('depth', { size: [iw, ih], format: 'depth32float', usage: usage.RENDER_ATTACHMENT \| usage.TEXTURE_BINDING }, iw * ih * 4)` (actualización) | [L698](renderer/renderer.js#L698) |
| `hdrView` | `this.hdr.createView()` (actualización) | [L699](renderer/renderer.js#L699) |
| `depthView` | `this.depth.createView()` (actualización) | [L700](renderer/renderer.js#L700) |
| `canvasResolution` | `null` (actualización) | [L704](renderer/renderer.js#L704) |
| `renderFilter` | `filter` (actualización) | [L718](renderer/renderer.js#L718) |
| `instanceSlots` | `new Map()` (actualización) | [L729](renderer/renderer.js#L729) |
| `hasOccluders` | `hasOccluders` (actualización) | [L750](renderer/renderer.js#L750) |
| `orderedTransparency` | `useOrderedTransparency(this,hasOccluders)` (actualización) | [L751](renderer/renderer.js#L751) |
| `instanceObserver` | `t=>invalidateInstance(this,t)` (actualización) | [L834](renderer/renderer.js#L834) |
| `transparentBatches` | `[]` (actualización) | [L838](renderer/renderer.js#L838) |
| `opaqueBatches` | `[]` (actualización) | [L838](renderer/renderer.js#L838) |
| `rebuildTouchRevision` | `this.world.touchRevision` (actualización) | [L843](renderer/renderer.js#L843) |
| `shadowTransformRevision` | `-1` (actualización) | [L851](renderer/renderer.js#L851) |
| `presentedTransforms` | `new Set()` (actualización) | [L853](renderer/renderer.js#L853) |
| `instancePresentationEpoch` | `epoch` (actualización) | [L858](renderer/renderer.js#L858) |
| `instanceDirtyOrder` | `[]` (actualización) | [L860](renderer/renderer.js#L860) |
| `shadowTransformBounds` | `new Float64Array(7)` (actualización) | [L909](renderer/renderer.js#L909) |
| `volumetricSun` | `0` (actualización) | [L1047](renderer/renderer.js#L1047) |
| `lightLimit` | `Math.max(0,Math.min(Math.floor(this.maxLocalLights??4096),Math.floor((this.device.limits?.maxStorageBufferBindingSize??262144)/64),Math.floor((this.device.limits?.maxBufferSiz…` (actualización) | [L1054](renderer/renderer.js#L1054) |
| `fogClear` | `this.clearColor.map((v,i)=>i<3?v+(fog.color[i]-v)*amount:v)` (actualización) | [L1110](renderer/renderer.js#L1110) |
| `localLightUploadBytes` | `lightDirty?count*64:0` (actualización) | [L1117](renderer/renderer.js#L1117) |
| `videoSkyTask` | `(async()=>{ const module=await this.compileModule(videoSkyWGSL,'Video sky'); const pipeline=await this.device.createRenderPipelineAsync({layout:'auto',vertex:{module,entryPoin…` (actualización) | [L1124](renderer/renderer.js#L1124) |
| `videoSkyGroup` | `group` (actualización) | [L1128](renderer/renderer.js#L1128) |
| `videoSkyPipeline` | `pipeline` (actualización) | [L1128](renderer/renderer.js#L1128) |
| `orderedVisibilityTask` | `(async()=>{ const d=this.device,m=await this.compileModule(orderedCullingWGSL,'Ordered GPU visibility'); const pipeline=(entryPoint,layout)=>d.createComputePipelineAsync({layo…` (actualización) | [L1135](renderer/renderer.js#L1135) |
| `orderedCompute` | `compute` (actualización) | [L1140](renderer/renderer.js#L1140) |
| `visibilityDispatches` | `0` (actualización) | [L1158](renderer/renderer.js#L1158) |
| `visibilityCachedBatches` | `0` (actualización) | [L1158](renderer/renderer.js#L1158) |
| `visibilityFrame` | `-1` (actualización) | [L1160](renderer/renderer.js#L1160) |
| `visibilityPlanes` | `new Float32Array(24)` (actualización) | [L1169](renderer/renderer.js#L1169) |
| `visibilityCulling` | `this.culling` (actualización) | [L1172](renderer/renderer.js#L1172) |
| `visibilityOrdered` | `this.orderedTransparency` (actualización) | [L1172](renderer/renderer.js#L1172) |
| `visibilityPending` | `new Set()` (actualización) | [L1173](renderer/renderer.js#L1173) |
| `skyGroup` | `makeGroup(this.device,this.skyPipeline,0,[buf(this.clusters.uniform),...this.environment.bindings(true),buf(this.cameraBuffer),this.environment.skyView,this.environment.skyFlo…` (actualización) | [L1216](renderer/renderer.js#L1216) |
| `skyRevision` | `this.environment.revision` (actualización) | [L1217](renderer/renderer.js#L1217) |
| `boundSkyView` | `this.environment.skyView` (actualización) | [L1217](renderer/renderer.js#L1217) |
| `boundSkyFloatView` | `this.environment.skyFloatView` (actualización) | [L1217](renderer/renderer.js#L1217) |
| `boundSkyCubeView` | `this.environment.skyCubeView` (actualización) | [L1217](renderer/renderer.js#L1217) |
| `lastGameTime` | `timing.time` (actualización) | [L1249](renderer/renderer.js#L1249) |
| `lastUnscaledTime` | `timing.unscaledTime` (actualización) | [L1249](renderer/renderer.js#L1249) |
| `sampleThisFrame` | `!target && (this.captureGeometry \|\| autoSample)` (actualización) | [L1253](renderer/renderer.js#L1253) |
| `windShadowKey` | `key` (actualización) | [L1290](renderer/renderer.js#L1290) |
| `visibilitySubmittedFrame` | `this.renderSerial` (actualización) | [L1306](renderer/renderer.js#L1306) |
| `geometryMetricsError` | `null` (actualización) | [L1346](renderer/renderer.js#L1346) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(device, canvas, world, stableVisibility=true, memoryHint)` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L90](renderer/renderer.js#L90) |
| `async init()` | Consultar implementación y consumidores; miembro init. | [L151](renderer/renderer.js#L151) |
| `createTexture(width, height, rgba, options={})` | Crea texture. | [L247](renderer/renderer.js#L247) |
| `async loadKTX2(input, options={})` | Carga ktx2. | [L248](renderer/renderer.js#L248) |
| `createLightmap(width, height, rgb, {format='rgba16float',owner=null,shadowMask=null}={})` | RGB irradiance in linear units, converted once during preparation. | [L250](renderer/renderer.js#L250) |
| `nativeLightmapSource(width, height, ktx2)` | Return null only for a valid asset unsupported by this device. | [L277](renderer/renderer.js#L277) |
| `async loadLightmap({width,height,ktx2=null,rgb=null,format='auto',owner=null}={})` | compressed atlas on CPU or fetch the RGB fallback on a compatible GPU. | [L286](renderer/renderer.js#L286) |
| `get bakingLights()` | Consultar implementación y consumidores; miembro baking lights. | [L296](renderer/renderer.js#L296) |
| `set bakingLights(mode)` | Consultar implementación y consumidores; miembro baking lights. | [L297](renderer/renderer.js#L297) |
| `setDirectBake(config)` | Null uninstalls; stale inputs automatically fall back to realtime. | [L306](renderer/renderer.js#L306) |
| `setLightmapChart(actant, rect, worldMatrix=null)` | A chart is valid for this receiver placement, mesh and material only. | [L315](renderer/renderer.js#L315) |
| `async prepareLightmapPipeline(instanceAtlas=false)` | Prepara lightmap pipeline. | [L329](renderer/renderer.js#L329) |
| `async createLightmappedMaterial(options={})` | Crea lightmapped material. | [L355](renderer/renderer.js#L355) |
| `createLightmapVariant(base, atlas)` | A regional atlas uses the authored base material, never modifies it. | [L361](renderer/renderer.js#L361) |
| `bindMaterial(material, lightmapped=false, pipeline=lightmapped?this.lightmapPipeline:this.pipeline, view=materialViewResolver())` | Vincula material. | [L390](renderer/renderer.js#L390) |
| `buildMaterialGroups(material, view=materialViewResolver())` | roll back a failed texture replacement without leaving stale GPU views. | [L396](renderer/renderer.js#L396) |
| `refreshTexture(handle)` | Consultar implementación y consumidores; miembro refresh texture. | [L405](renderer/renderer.js#L405) |
| `setMaterialTextures(material, { texture = material.textures[0], normalMap = material.data[8] ? material.textures[1] : null, ormMap = (material.data[9] & 1) ? material.textures[2] : null, aoMap = material.aoMap, emissiveMap = material.emissiveMap, specularMap = material.specularMap, specularColorMap = material.specularColorMap } = {})` | Establece material textures. | [L417](renderer/renderer.js#L417) |
| `releaseTexture(texture)` | Libera o programa retiro de texture. | [L466](renderer/renderer.js#L466) |
| `createMesh(geometry, options={})` | Crea mesh. | [L470](renderer/renderer.js#L470) |
| `async createMeshAsync(geometry, options, work)` | Crea mesh async. | [L490](renderer/renderer.js#L490) |
| `async generateLOD(mesh, geometry, options={}, consumeGeometry=false)` | Consultar implementación y consumidores; miembro generate lod. | [L529](renderer/renderer.js#L529) |
| `createMaterial({ water = false, color = water ? [.015,.07,.09,1] : [1, 1, 1, 1], metallic = 0, roughness = water ? .12 : .65, emissive = 0, emissiveColor = [0,0,0], emissiveMap = null, workflow = 'metallicRoughness', specularFactor = 1, specularColor = [1,1,1], specularMap = null, specularColorMap = null, weatherExposure = 0, unlit = false, lightingModel = 'pbr', texture = this.white, normalMap = null, ormMap = null, aoMap = null, specularAA = water \|\| !!normal…)` | Crea material. | [L556](renderer/renderer.js#L556) |
| `setLightmapIntensity(material, intensity)` | Reuse the unused impostor.z slot: lightmapped materials cannot be impostors. | [L635](renderer/renderer.js#L635) |
| `setLightmapBlend(material, blend)` | Diffuse replacement weight; the fourth impostor slot is unused by lightmapped materials. | [L645](renderer/renderer.js#L645) |
| `async createCustomMaterial(hook, options={})` | Compile an opt-in color hook once per source/mode; existing materials stay intact on error. | [L655](renderer/renderer.js#L655) |
| `resize(target=null)` | Consultar implementación y consumidores; miembro resize. | [L677](renderer/renderer.js#L677) |
| `setCanvasResolution(width=null, height=null)` | Override only the canvas output size. Offscreen targets and HDR scaling keep their contracts. | [L703](renderer/renderer.js#L703) |
| `setResolutionScale(v)` | Establece resolution scale. | [L709](renderer/renderer.js#L709) |
| `setRenderFilter(filter=null)` | Optional presentation-only filter. The World and its components stay intact. | [L715](renderer/renderer.js#L715) |
| `releaseBatch(b)` | Libera o programa retiro de batch. | [L720](renderer/renderer.js#L720) |
| `rebuild()` | Consultar implementación y consumidores; miembro rebuild. | [L728](renderer/renderer.js#L728) |
| `updateInstances(lighting)` | Actualiza instances. | [L848](renderer/renderer.js#L848) |
| `updateTextureStreaming(now)` | demand across all materials and instances; unknown consumers fail open. | [L949](renderer/renderer.js#L949) |
| `ensureLightCapacity(count)` | Garantiza light capacity. | [L1020](renderer/renderer.js#L1020) |
| `updateCamera(camera, timing=null, upload=true)` | Actualiza camera. | [L1030](renderer/renderer.js#L1030) |
| `async prepareVideoSky()` | Explicit fast mode skips ordered pipeline preparation until requested. | [L1122](renderer/renderer.js#L1122) |
| `async prepareOrderedVisibility()` | Prepara ordered visibility. | [L1132](renderer/renderer.js#L1132) |
| `dispatchVisibility(encoder, pipeline, group, include=()=>true, label='GPU visibility', ordered=null)` | Consultar implementación y consumidores; miembro dispatch visibility. | [L1144](renderer/renderer.js#L1144) |
| `cull(encoder)` | Consultar implementación y consumidores; miembro cull. | [L1156](renderer/renderer.js#L1156) |
| `drawBatch(pass, b, args=b.args)` | Dibuja batch. | [L1183](renderer/renderer.js#L1183) |
| `opaque(encoder)` | Consultar implementación y consumidores; miembro opaque. | [L1189](renderer/renderer.js#L1189) |
| `render(camera, timing=null, target=null)` | Renderiza el objeto. | [L1248](renderer/renderer.js#L1248) |
| `async measureGeometry({details=false}={})` | Read actual GPU indirect instance counts. Snapshot metadata before awaiting. | [L1355](renderer/renderer.js#L1355) |
| `async readHDR({x=0,y=0,width=this.width-x,height=this.height-y}={})` | Diagnostic only: copy HDR pixels from the completed primary pass. | [L1417](renderer/renderer.js#L1417) |
| `async captureGeometryNow(camera, options)` | Captura geometry now. | [L1430](renderer/renderer.js#L1430) |
| `async measureVisible()` | Consultar implementación y consumidores; miembro measure visible. | [L1431](renderer/renderer.js#L1431) |
| `dispose()` | Finaliza y libera recursos de el objeto. | [L1432](renderer/renderer.js#L1432) |


## renderer/shadows.js

Renderizado WebGPU y subsistemas gráficos. Main; no usar como ciclo de simulación alternativo.

### ShadowManager

Clase del módulo shadows.js; Renderizado WebGPU y subsistemas gráficos. Main; no usar como ciclo de simulación alternativo.

- Fuente: [renderer/shadows.js:129](renderer/shadows.js#L129). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `renderer` | `renderer` | [L131](renderer/shadows.js#L131) |
| `device` | `renderer.device` | [L131](renderer/shadows.js#L131) |
| `resources` | `renderer.resources` | [L131](renderer/shadows.js#L131) |
| `enabled` | `true` | [L132](renderer/shadows.js#L132) |
| `resolution` | `1024` | [L132](renderer/shadows.js#L132) |
| `maxViews` | `MAX_SHADOW_VIEWS` | [L132](renderer/shadows.js#L132) |
| `softness` | `1` | [L133](renderer/shadows.js#L133) |
| `bias` | `.001` | [L133](renderer/shadows.js#L133) |
| `normalBias` | `.025` | [L133](renderer/shadows.js#L133) |
| `strength` | `1` | [L133](renderer/shadows.js#L133) |
| `cache` | `true` | [L133](renderer/shadows.js#L133) |
| `coarseCulling` | `true` | [L133](renderer/shadows.js#L133) |
| `directSingletons` | `true` | [L133](renderer/shadows.js#L133) |
| `directDraws` | `0` | [L133](renderer/shadows.js#L133) |
| `coarseRejected` | `0` | [L133](renderer/shadows.js#L133) |
| `coarseInstances` | `0` | [L133](renderer/shadows.js#L133) |
| `views` | `[]` | [L134](renderer/shadows.js#L134) |
| `pending` | `[]` | [L134](renderer/shadows.js#L134) |
| `data` | `new Float32Array(MAX_SHADOW_VIEWS*24+4)` | [L134](renderer/shadows.js#L134) |
| `cascades` | `[]` | [L134](renderer/shadows.js#L134) |
| `dataWords` | `new Uint32Array(this.data.buffer)` | [L134](renderer/shadows.js#L134) |
| `layers` | `0` | [L135](renderer/shadows.js#L135) |
| `size` | `0` | [L135](renderer/shadows.js#L135) |
| `uniformUploads` | `0` | [L135](renderer/shadows.js#L135) |
| `uniformUploadBytes` | `0` | [L135](renderer/shadows.js#L135) |
| `uploadedData` | `null` | [L135](renderer/shadows.js#L135) |
| `drawCalls` | `0` | [L135](renderer/shadows.js#L135) |
| `dispatches` | `0` | [L135](renderer/shadows.js#L135) |
| `dropped` | `0` | [L135](renderer/shadows.js#L135) |
| `cached` | `0` | [L135](renderer/shadows.js#L135) |
| `spatiallyCached` | `0` | [L135](renderer/shadows.js#L135) |
| `noLOD` | `this.resources.buffer('shadow rigid LOD policy',32,GPUBufferUsage.UNIFORM\|GPUBufferUsage.COPY_DST,new Uint32Array(8))` | [L136](renderer/shadows.js#L136) |
| `uniform` | `this.resources.buffer('shadow sampling data',this.data.byteLength,GPUBufferUsage.UNIFORM\|GPUBufferUsage.COPY_DST)` | [L137](renderer/shadows.js#L137) |
| `sampler` | `this.device.createSampler({compare:'less-equal',magFilter:'linear',minFilter:'linear',addressModeU:'clamp-to-edge',addressModeV:'clamp-to-edge'})` | [L138](renderer/shadows.js#L138) |
| `qualitySettings` | `{...settings}` (actualización) | [L140](renderer/shadows.js#L140) |
| `center` | `center` (actualización) | [L143](renderer/shadows.js#L143) |
| `far` | `far` (actualización) | [L143](renderer/shadows.js#L143) |
| `camera` | `camera` (actualización) | [L143](renderer/shadows.js#L143) |
| `requestedSize` | `2**Math.floor(Math.log2(Math.min(requested,cap)))` (actualización) | [L148](renderer/shadows.js#L148) |
| `texture` | `this.resources.texture('shadow depth array',{size:[size,size,layers],format:'depth32float',usage:GPUTextureUsage.RENDER_ATTACHMENT\|GPUTextureUsage.TEXTURE_BINDING},size*size*l…` (actualización) | [L171](renderer/shadows.js#L171) |
| `arrayView` | `this.texture.createView({dimension:'2d-array'})` (actualización) | [L172](renderer/shadows.js#L172) |
| `group` | `makeGroup(this.device,this.renderer.pipeline,2,[buf(this.uniform),this.arrayView,this.sampler])` (actualización) | [L173](renderer/shadows.js#L173) |
| `singletonIndex` | `null` (actualización) | [L186](renderer/shadows.js#L186) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(renderer)` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L130](renderer/shadows.js#L130) |
| `configureQuality(settings)` | Configura quality. | [L140](renderer/shadows.js#L140) |
| `refreshQuality()` | Consultar implementación y consumidores; miembro refresh quality. | [L141](renderer/shadows.js#L141) |
| `begin(center, far, camera=null)` | Consultar implementación y consumidores; miembro begin. | [L142](renderer/shadows.js#L142) |
| `register(light, position, direction, maskBake=null)` | Consultar implementación y consumidores; miembro register. | [L150](renderer/shadows.js#L150) |
| `allocate()` | Consultar implementación y consumidores; miembro allocate. | [L167](renderer/shadows.js#L167) |
| `releaseBatch(b)` | Libera o programa retiro de batch. | [L177](renderer/shadows.js#L177) |
| `resetBatch(b)` | Reinicia batch. | [L181](renderer/shadows.js#L181) |
| `prepare(casterRevision)` | Prepara el objeto. | [L182](renderer/shadows.js#L182) |
| `render(encoder)` | Renderiza el objeto. | [L216](renderer/shadows.js#L216) |
| `submitted()` | Depth is reusable only after the enclosing command buffer is submitted. | [L258](renderer/shadows.js#L258) |
| `stats()` | Consultar implementación y consumidores; miembro stats. | [L259](renderer/shadows.js#L259) |


## renderer/skinning.js

Renderizado WebGPU y subsistemas gráficos. Main; no usar como ciclo de simulación alternativo.

### SkinningManager

Clase del módulo skinning.js; Renderizado WebGPU y subsistemas gráficos. Main; no usar como ciclo de simulación alternativo.

- Fuente: [renderer/skinning.js:75](renderer/skinning.js#L75). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `r` | `renderer` | [L76](renderer/skinning.js#L76) |
| `assets` | `new Set()` | [L76](renderer/skinning.js#L76) |
| `meshes` | `new Set()` | [L76](renderer/skinning.js#L76) |
| `byActor` | `new WeakMap()` | [L76](renderer/skinning.js#L76) |
| `shared` | `new Set()` | [L76](renderer/skinning.js#L76) |
| `slots` | `new Set()` | [L76](renderer/skinning.js#L76) |
| `pending` | `[]` | [L76](renderer/skinning.js#L76) |
| `stats` | `{skinMeshes:0,skinDispatches:0,skinVertices:0,skinUploadBytes:0,skinPaletteBytes:0,skinFullPaletteEquivalentBytes:0,skinPaletteUploadBytes:0,skinFullPaletteUploadEquivalentByt…` | [L76](renderer/skinning.js#L76) |
| `cullingEnabled` | `true` | [L76](renderer/skinning.js#L76) |
| `boxOcclusionEnabled` | `true` | [L76](renderer/skinning.js#L76) |
| `morphLODEnabled` | `true` | [L76](renderer/skinning.js#L76) |
| `morphAssetCount` | `0` | [L76](renderer/skinning.js#L76) |
| `worldScales` | `new WeakMap()` | [L76](renderer/skinning.js#L76) |
| `lodEnabled` | `true` | [L76](renderer/skinning.js#L76) |
| `lodAssetBytes` | `0` | [L76](renderer/skinning.js#L76) |
| `lodStats` | `{skinLODLevels:[0,0,0,0],skinLODBaseTriangles:0,skinLODSelectedTriangles:0,skinLODAssetBytes:0}` | [L76](renderer/skinning.js#L76) |
| `pipeline` | `await this.r.device.createComputePipelineAsync({layout:'auto',compute:{module:await module(skinningWGSL,'GPU Skinning'),entryPoint:'main'}})` (actualización) | [L77](renderer/skinning.js#L77) |
| `morphPipeline` | `await this.r.device.createComputePipelineAsync({layout:'auto',compute:{module:await module(morphSkinningWGSL,'GPU Morph Skinning'),entryPoint:'main'}})` (actualización) | [L77](renderer/skinning.js#L77) |
| `externalPoses` | `new WeakMap()` (actualización) | [L104](renderer/skinning.js#L104) |
| `paletteScratch` | `new Float32Array(layout.count*16)` (actualización) | [L204](renderer/skinning.js#L204) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(renderer)` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L76](renderer/skinning.js#L76) |
| `async init(module)` | Consultar implementación y consumidores; miembro init. | [L77](renderer/skinning.js#L77) |
| `createAsset(geometry, joints, weights, skeleton, morph=null)` | Crea asset. | [L78](renderer/skinning.js#L78) |
| `addLOD(asset, level)` | LOD assets are owned by the base asset; only selected levels allocate output slots. | [L80](renderer/skinning.js#L80) |
| `createMesh(asset, actor, morphState=null, {sharePose=false}={})` | Logical meshes opt in to exact pose sharing. GPU outputs belong to slots, not actors. | [L82](renderer/skinning.js#L82) |
| `validateExternalPose(actor, palette, frame, sample=0)` | to the worker immediately after publishing because we own this small copy. | [L89](renderer/skinning.js#L89) |
| `publishExternalPose(actor, palette, frame, sample=0, groups=null)` | Consultar implementación y consumidores; miembro publish external pose. | [L102](renderer/skinning.js#L102) |
| `poseFor(mesh)` | Consultar implementación y consumidores; miembro pose for. | [L125](renderer/skinning.js#L125) |
| `descriptor(asset, actor, morphState)` | Consultar implementación y consumidores; miembro descriptor. | [L130](renderer/skinning.js#L130) |
| `allocateOutput(m)` | Consultar implementación y consumidores; miembro allocate output. | [L131](renderer/skinning.js#L131) |
| `freeOutput(m)` | Consultar implementación y consumidores; miembro free output. | [L132](renderer/skinning.js#L132) |
| `resolveMesh(m)` | Resuelve mesh. | [L133](renderer/skinning.js#L133) |
| `resolveShared(camera=null, visibility=null)` | A mesh used by several render components is retained if any use needs it. | [L138](renderer/skinning.js#L138) |
| `worldScale(t, mat)` | Consultar implementación y consumidores; miembro world scale. | [L200](renderer/skinning.js#L200) |
| `releaseMesh(m)` | Libera o programa retiro de mesh. | [L201](renderer/skinning.js#L201) |
| `releaseAsset(a)` | Libera o programa retiro de asset. | [L202](renderer/skinning.js#L202) |
| `prune()` | Consultar implementación y consumidores; miembro prune. | [L203](renderer/skinning.js#L203) |
| `prepare()` | Prepara el objeto. | [L204](renderer/skinning.js#L204) |
| `render(encoder)` | Renderiza el objeto. | [L207](renderer/skinning.js#L207) |
| `async readMesh(m)` | Lee mesh. | [L208](renderer/skinning.js#L208) |


## renderer/transparent-order.js

Renderizado WebGPU y subsistemas gráficos. Main; no usar como ciclo de simulación alternativo.

### TransparentOrder

Clase del módulo transparent-order.js; Renderizado WebGPU y subsistemas gráficos. Main; no usar como ciclo de simulación alternativo.

- Fuente: [renderer/transparent-order.js:8](renderer/transparent-order.js#L8). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `entries` | `[]` | [L9](renderer/transparent-order.js#L9) |
| `visible` | `[]` | [L10](renderer/transparent-order.js#L10) |
| `runs` | `[]` | [L11](renderer/transparent-order.js#L11) |
| `draws` | `0` | [L12](renderer/transparent-order.js#L12) |
| `uploadedBytes` | `0` | [L13](renderer/transparent-order.js#L13) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `reset(batches)` | Reinicia el objeto. | [L14](renderer/transparent-order.js#L14) |
| `prepare(batches, view, planes, queue)` | Prepara el objeto. | [L21](renderer/transparent-order.js#L21) |


## renderer/wind.js

Renderizado WebGPU y subsistemas gráficos. Main; no usar como ciclo de simulación alternativo.

### WindField

Clase del módulo wind.js; Renderizado WebGPU y subsistemas gráficos. Main; no usar como ciclo de simulación alternativo.

- Fuente: [renderer/wind.js:57](renderer/wind.js#L57). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `world` | `world` | [L58](renderer/wind.js#L58) |
| `settings` | `Object.freeze(Object.fromEntries(Object.entries(windFields).map(([key,d])=>[key,d.value])))` | [L58](renderer/wind.js#L58) |
| `frameSettings` | `this.settings` | [L58](renderer/wind.js#L58) |
| `zones` | `[]` | [L58](renderer/wind.js#L58) |
| `clipped` | `0` | [L58](renderer/wind.js#L58) |
| `phase` | `0` | [L58](renderer/wind.js#L58) |
| `gain` | `1` | [L58](renderer/wind.js#L58) |
| `origin` | `world.origin` | [L58](renderer/wind.js#L58) |
| `gpuData` | `new Float32Array(WIND_WORDS)` | [L58](renderer/wind.js#L58) |
| `gpuLength` | `12` | [L58](renderer/wind.js#L58) |
| `gpuRevision` | `0` | [L58](renderer/wind.js#L58) |
| `maxSpeed` | `0` | [L58](renderer/wind.js#L58) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(world)` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L58](renderer/wind.js#L58) |
| `configure(options={})` | Configura el objeto. | [L59](renderer/wind.js#L59) |
| `createZone(actant, options={})` | Crea zone. | [L63](renderer/wind.js#L63) |
| `createReceiver(actant, options={})` | Crea receiver. | [L68](renderer/wind.js#L68) |
| `prepare(time, scale=1)` | Prepara el objeto. | [L72](renderer/wind.js#L72) |
| `packGPU()` | Consultar implementación y consumidores; miembro pack gpu. | [L86](renderer/wind.js#L86) |
| `sample(position)` | Muestrea el objeto. | [L97](renderer/wind.js#L97) |
| `report()` | Devuelve informe de el objeto. | [L108](renderer/wind.js#L108) |


## streaming/chunk-jobs.js

Residencia y planificación espacial; no saltar sus presupuestos.

### VisualChunkJobs

worker, so a synchronous generator cannot stall newer regions.

- Fuente: [streaming/chunk-jobs.js:6](streaming/chunk-jobs.js#L6). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `module` | `new URL(module,import.meta.url).href` | [L9](streaming/chunk-jobs.js#L9) |
| `exportName` | `exportName` | [L9](streaming/chunk-jobs.js#L9) |
| `resolve` | `resolve` | [L9](streaming/chunk-jobs.js#L9) |
| `limit` | `workers` | [L9](streaming/chunk-jobs.js#L9) |
| `maxBytes` | `maxBytes` | [L9](streaming/chunk-jobs.js#L9) |
| `timeoutMs` | `timeoutMs` | [L9](streaming/chunk-jobs.js#L9) |
| `factory` | `workerFactory??(typeof Worker==='function'?()=>new Worker(new URL('./chunk-worker.js',import.meta.url),{type:'module'}):null)` | [L9](streaming/chunk-jobs.js#L9) |
| `slots` | `new Set()` | [L9](streaming/chunk-jobs.js#L9) |
| `next` | `0` | [L9](streaming/chunk-jobs.js#L9) |
| `closed` | `false` | [L9](streaming/chunk-jobs.js#L9) |
| `unavailable` | `!this.factory` | [L9](streaming/chunk-jobs.js#L9) |
| `stats` | `{submitted:0,completed:0,cancelled:0,failed:0,created:0,transferredBytes:0,workerMs:0,submitMs:0,elapsedMs:0,receiveMainMs:0,receiveMainMaxMs:0,postMessageMaxMs:0,createMs:0,c…` | [L9](streaming/chunk-jobs.js#L9) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor({module,exportName='prepareVisualChunk',resolve,workers,maxBytes,workerFactory,timeoutMs=30000})` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L7](streaming/chunk-jobs.js#L7) |
| `get active()` | Consultar implementación y consumidores; miembro active. | [L11](streaming/chunk-jobs.js#L11) |
| `get available()` | Consultar implementación y consumidores; miembro available. | [L12](streaming/chunk-jobs.js#L12) |
| `remove(slot)` | Elimina el objeto. | [L13](streaming/chunk-jobs.js#L13) |
| `finish(slot, error, data, discard=false)` | Consultar implementación y consumidores; miembro finish. | [L14](streaming/chunk-jobs.js#L14) |
| `create()` | Crea el objeto. | [L15](streaming/chunk-jobs.js#L15) |
| `prepare()` | Start the same bounded worker before cooperative input preparation when needed. | [L20](streaming/chunk-jobs.js#L20) |
| `submit(x, z, {signal,chunkSize,maxBytes=this.maxBytes,input,transfer=[],heightfieldLOD=false,traceTiming=false})` | Consultar implementación y consumidores; miembro submit. | [L25](streaming/chunk-jobs.js#L25) |
| `close()` | Cierra el objeto. | [L33](streaming/chunk-jobs.js#L33) |
| `report()` | Devuelve informe de el objeto. | [L34](streaming/chunk-jobs.js#L34) |


## streaming/static-assets.js

Residencia y planificación espacial; no saltar sus presupuestos.

### StaticAssetStreaming

Clase del módulo static-assets.js; Residencia y planificación espacial; no saltar sus presupuestos.

- Fuente: [streaming/static-assets.js:11](streaming/static-assets.js#L11). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `r` | `renderer` | [L12](streaming/static-assets.js#L12) |
| `world` | `world` | [L12](streaming/static-assets.js#L12) |
| `procedural` | `procedural` | [L12](streaming/static-assets.js#L12) |
| `visibility` | `procedural?.visibility??new StreamingVisibility(renderer,world)` | [L12](streaming/static-assets.js#L12) |
| `assets` | `new Set()` | [L12](streaming/static-assets.js#L12) |
| `sources` | `new Set()` | [L12](streaming/static-assets.js#L12) |
| `resident` | `new Map()` | [L12](streaming/static-assets.js#L12) |
| `bytes` | `0` | [L12](streaming/static-assets.js#L12) |
| `sourceBytes` | `0` | [L12](streaming/static-assets.js#L12) |
| `loaded` | `0` | [L12](streaming/static-assets.js#L12) |
| `unloaded` | `0` | [L12](streaming/static-assets.js#L12) |
| `failures` | `0` | [L12](streaming/static-assets.js#L12) |
| `lastError` | `null` | [L12](streaming/static-assets.js#L12) |
| `jobs` | `null` | [L12](streaming/static-assets.js#L12) |
| `closed` | `false` | [L12](streaming/static-assets.js#L12) |
| `preparing` | `false` | [L12](streaming/static-assets.js#L12) |
| `dirty` | `true` | [L12](streaming/static-assets.js#L12) |
| `candidates` | `[]` | [L12](streaming/static-assets.js#L12) |
| `plans` | `[]` | [L12](streaming/static-assets.js#L12) |
| `plansByPage` | `new Map()` | [L12](streaming/static-assets.js#L12) |
| `hlodEnabled` | `true` | [L12](streaming/static-assets.js#L12) |
| `simplifiedEnabled` | `true` | [L12](streaming/static-assets.js#L12) |
| `lastMs` | `0` | [L12](streaming/static-assets.js#L12) |
| `uploadedBytes` | `0` | [L12](streaming/static-assets.js#L12) |
| `partitionWorkers` | `0` | [L12](streaming/static-assets.js#L12) |
| `partitionFallbacks` | `0` | [L12](streaming/static-assets.js#L12) |
| `transitionBlocked` | `0` | [L12](streaming/static-assets.js#L12) |
| `transitions` | `0` | [L12](streaming/static-assets.js#L12) |
| `cacheHits` | `0` | [L12](streaming/static-assets.js#L12) |
| `cacheExpired` | `0` | [L12](streaming/static-assets.js#L12) |
| `cacheEvicted` | `0` | [L12](streaming/static-assets.js#L12) |
| `nextCacheExpiry` | `Infinity` | [L12](streaming/static-assets.js#L12) |
| `cursor` | `0` (actualización) | [L53](streaming/static-assets.js#L53) |
| `lastEye` | `null` (actualización) | [L53](streaming/static-assets.js#L53) |
| `lastBudget` | `cap` (actualización) | [L74](streaming/static-assets.js#L74) |
| `lastCacheBudget` | `this.r.resourcePolicy.streamingCacheBudget()` (actualización) | [L100](streaming/static-assets.js#L100) |
| `accepted` | `accepted` (actualización) | [L109](streaming/static-assets.js#L109) |
| `signature` | `signature` (actualización) | [L122](streaming/static-assets.js#L122) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(renderer, world, procedural)` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L12](streaming/static-assets.js#L12) |
| `cpuBudget()` | Consultar implementación y consumidores; miembro cpu budget. | [L13](streaming/static-assets.js#L13) |
| `budget()` | Consultar implementación y consumidores; miembro budget. | [L14](streaming/static-assets.js#L14) |
| `async prepare(geometry, options={}, signal)` | Prepara el objeto. | [L15](streaming/static-assets.js#L15) |
| `prepareWhole(geometry, atlases)` | UV2 geometry is kept whole; splitting or HLOD could invalidate its charts. | [L32](streaming/static-assets.js#L32) |
| `discard(asset)` | Consultar implementación y consumidores; miembro discard. | [L42](streaming/static-assets.js#L42) |
| `register(actant, asset, config)` | Consultar implementación y consumidores; miembro register. | [L43](streaming/static-assets.js#L43) |
| `detach(page, s, retain=false)` | Consultar implementación y consumidores; miembro detach. | [L44](streaming/static-assets.js#L44) |
| `release(page)` | Libera o programa retiro de el objeto. | [L48](streaming/static-assets.js#L48) |
| `evictCached(required=Infinity)` | Never retain another representation of active coverage at its expense. | [L51](streaming/static-assets.js#L51) |
| `expireCache(now)` | Consultar implementación y consumidores; miembro expire cache. | [L52](streaming/static-assets.js#L52) |
| `unregister(s)` | Consultar implementación y consumidores; miembro unregister. | [L53](streaming/static-assets.js#L53) |
| `attach(page, s)` | Consultar implementación y consumidores; miembro attach. | [L54](streaming/static-assets.js#L54) |
| `select(s, transform, eye, reach, snapshot, profile)` | Consultar implementación y consumidores; miembro select. | [L66](streaming/static-assets.js#L66) |
| `replan(cap, eye, reach, now)` | until every requested replacement is ready. If overlap does not fit, keep old. | [L73](streaming/static-assets.js#L73) |
| `syncAttachments(plans=this.plans)` | Consultar implementación y consumidores; miembro sync attachments. | [L111](streaming/static-assets.js#L111) |
| `update(camera, {allowUpload=true,now=performance.now()}={})` | Actualiza el objeto. | [L116](streaming/static-assets.js#L116) |
| `retryFailed()` | Consultar implementación y consumidores; miembro retry failed. | [L129](streaming/static-assets.js#L129) |
| `meshesFor(sources)` | Consultar implementación y consumidores; miembro meshes for. | [L130](streaming/static-assets.js#L130) |
| `report()` | Devuelve informe de el objeto. | [L131](streaming/static-assets.js#L131) |
| `close()` | Cierra el objeto. | [L132](streaming/static-assets.js#L132) |


## streaming/visibility-priority.js

Residencia y planificación espacial; no saltar sus presupuestos.

### StreamingVisibility

Clase del módulo visibility-priority.js; Residencia y planificación espacial; no saltar sus presupuestos.

- Fuente: [streaming/visibility-priority.js:34](streaming/visibility-priority.js#L34). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `r` | `renderer` | [L35](streaming/visibility-priority.js#L35) |
| `world` | `world` | [L35](streaming/visibility-priority.js#L35) |
| `revision` | `0` | [L35](streaming/visibility-priority.js#L35) |
| `scanCount` | `0` | [L35](streaming/visibility-priority.js#L35) |
| `lastScan` | `-Infinity` | [L35](streaming/visibility-priority.js#L35) |
| `cached` | `null` | [L35](streaming/visibility-priority.js#L35) |
| `occluderCandidates` | `[]` | [L35](streaming/visibility-priority.js#L35) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(renderer, world)` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L35](streaming/visibility-priority.js#L35) |
| `snapshot(camera, now=performance.now())` | Consultar implementación y consumidores; miembro snapshot. | [L36](streaming/visibility-priority.js#L36) |


## streaming/visual.js

Residencia y planificación espacial; no saltar sus presupuestos.

### VisualStreaming

Optional regional irradiance pages and their material variants are tile-owned.

- Fuente: [streaming/visual.js:13](streaming/visual.js#L13). Exportada por este módulo; no necesariamente parte de la API pública estable.

| Propiedad escrita por la clase | Inicialización / asignación encontrada | Fuente |
|---|---|---|
| `r` | `renderer` | [L15](streaming/visual.js#L15) |
| `world` | `world` | [L16](streaming/visual.js#L16) |
| `origin` | `world.origin` | [L17](streaming/visual.js#L17) |
| `visibility` | `new StreamingVisibility(renderer,world)` | [L18](streaming/visual.js#L18) |
| `tiles` | `new Map()` | [L19](streaming/visual.js#L19) |
| `pending` | `new Map()` | [L20](streaming/visual.js#L20) |
| `errors` | `new Map()` | [L21](streaming/visual.js#L21) |
| `blocked` | `new Map()` | [L22](streaming/visual.js#L22) |
| `enabled` | `false` | [L23](streaming/visual.js#L23) |
| `bytes` | `0` | [L24](streaming/visual.js#L24) |
| `actantCount` | `0` | [L25](streaming/visual.js#L25) |
| `loaded` | `0` | [L26](streaming/visual.js#L26) |
| `unloaded` | `0` | [L27](streaming/visual.js#L27) |
| `cancelled` | `0` | [L28](streaming/visual.js#L28) |
| `signature` | `null` | [L29](streaming/visual.js#L29) |
| `order` | `[]` | [L30](streaming/visual.js#L30) |
| `wanted` | `new Set()` | [L31](streaming/visual.js#L31) |
| `settled` | `false` | [L32](streaming/visual.js#L32) |
| `lastMs` | `0` | [L33](streaming/visual.js#L33) |
| `jobs` | `null` | [L34](streaming/visual.js#L34) |
| `peakPreparedBytes` | `0` | [L35](streaming/visual.js#L35) |
| `uploadBytes` | `0` | [L36](streaming/visual.js#L36) |
| `uploadMs` | `0` | [L37](streaming/visual.js#L37) |
| `fallbackChunks` | `0` | [L38](streaming/visual.js#L38) |
| `resolveMainMs` | `0` | [L39](streaming/visual.js#L39) |
| `resolveMainMaxMs` | `0` | [L40](streaming/visual.js#L40) |
| `sourceBytes` | `0` | [L41](streaming/visual.js#L41) |
| `terrainTransitions` | `0` | [L42](streaming/visual.js#L42) |
| `terrainFailures` | `0` | [L43](streaming/visual.js#L43) |
| `terrainLODEnabled` | `true` | [L44](streaming/visual.js#L44) |
| `lodDirty` | `false` | [L45](streaming/visual.js#L45) |
| `lodRevision` | `0` | [L46](streaming/visual.js#L46) |
| `terrainBlocked` | `0` | [L47](streaming/visual.js#L47) |
| `terrainBuildMs` | `0` | [L48](streaming/visual.js#L48) |
| `terrainBuildMaxMs` | `0` | [L49](streaming/visual.js#L49) |
| `terrainBuilds` | `0` | [L50](streaming/visual.js#L50) |
| `cacheHits` | `0` | [L51](streaming/visual.js#L51) |
| `cacheExpired` | `0` | [L52](streaming/visual.js#L52) |
| `cacheEvicted` | `0` | [L53](streaming/visual.js#L53) |
| `nextCacheExpiry` | `Infinity` | [L54](streaming/visual.js#L54) |
| `lastCacheBudget` | `this.r.resourcePolicy.streamingCacheBudget()` (actualización) | [L146](streaming/visual.js#L146) |
| `center` | `null` (actualización) | [L193](streaming/visual.js#L193) |
| `source` | `null` (actualización) | [L194](streaming/visual.js#L194) |
| `contains` | `null` (actualización) | [L195](streaming/visual.js#L195) |
| `bounds` | `null` (actualización) | [L196](streaming/visual.js#L196) |
| `priorityRevision` | `null` (actualización) | [L197](streaming/visual.js#L197) |
| `priorityTime` | `-Infinity` (actualización) | [L198](streaming/visual.js#L198) |
| `lastBudget` | `this.lastCacheBudget=undefined` (actualización) | [L199](streaming/visual.js#L199) |
| `lodSignature` | `null` (actualización) | [L205](streaming/visual.js#L205) |
| `lodSnapshot` | `null` (actualización) | [L206](streaming/visual.js#L206) |
| `lodPolicySignature` | `null` (actualización) | [L208](streaming/visual.js#L208) |
| `lodCheckAt` | `-Infinity` (actualización) | [L209](streaming/visual.js#L209) |
| `lodProfile` | `profile` (actualización) | [L583](streaming/visual.js#L583) |

| Método / acceso | Responsabilidad y validación | Fuente |
|---|---|---|
| `constructor(renderer, world)` | Construcción e inicialización de la instancia; consultar los parámetros y requisitos de propiedad. | [L14](streaming/visual.js#L14) |
| `configure({source,chunkSize=64,contains=()=>true,worker=null,bounds=null,heightfieldLOD=false}={})` | Configura el objeto. | [L56](streaming/visual.js#L56) |
| `preparedBytes()` | Consultar implementación y consumidores; miembro prepared bytes. | [L67](streaming/visual.js#L67) |
| `async waitForPreparation()` | Consultar implementación y consumidores; miembro wait for preparation. | [L68](streaming/visual.js#L68) |
| `budget()` | Consultar implementación y consumidores; miembro budget. | [L70](streaming/visual.js#L70) |
| `release(k)` | Libera o programa retiro de el objeto. | [L71](streaming/visual.js#L71) |
| `releaseLightmaps(pages)` | Libera o programa retiro de lightmaps. | [L85](streaming/visual.js#L85) |
| `regionalMaterial(item, pages, geometryBytes)` | The renderer owns the texture format choice and the texture manager deduplicates. | [L92](streaming/visual.js#L92) |
| `evictCached(required=Infinity)` | extra ring and a deadline; do not extend CPU terrain or regional atlases. | [L128](streaming/visual.js#L128) |
| `trimCache()` | Consultar implementación y consumidores; miembro trim cache. | [L145](streaming/visual.js#L145) |
| `expireCache(now)` | Consultar implementación y consumidores; miembro expire cache. | [L164](streaming/visual.js#L164) |
| `cancel(k)` | Cancela el objeto. | [L181](streaming/visual.js#L181) |
| `disable()` | Consultar implementación y consumidores; miembro disable. | [L182](streaming/visual.js#L182) |
| `retryFailed()` | Consultar implementación y consumidores; miembro retry failed. | [L216](streaming/visual.js#L216) |
| `syncOrigin()` | Consultar implementación y consumidores; miembro sync origin. | [L217](streaming/visual.js#L217) |
| `select(camera)` | Consultar implementación y consumidores; miembro select. | [L230](streaming/visual.js#L230) |
| `distance(t)` | Consultar implementación y consumidores; miembro distance. | [L238](streaming/visual.js#L238) |
| `prioritize(camera, force=false)` | Consultar implementación y consumidores; miembro prioritize. | [L239](streaming/visual.js#L239) |
| `refresh(center, now)` | Consultar implementación y consumidores; miembro refresh. | [L269](streaming/visual.js#L269) |
| `validate(data)` | Valida el objeto. | [L298](streaming/visual.js#L298) |
| `terrainSource(items, p)` | Source admission shares the static GLB CPU budget. | [L325](streaming/visual.js#L325) |
| `terrainLevel(t)` | Consultar implementación y consumidores; miembro terrain level. | [L343](streaming/visual.js#L343) |
| `updateTerrainLOD(nearOnly=false)` | Actualiza terrain lod. | [L346](streaming/visual.js#L346) |
| `buildTerrainLevel(a, level)` | Construye terrain level. | [L395](streaming/visual.js#L395) |
| `commit(p)` | Consultar implementación y consumidores; miembro commit. | [L404](streaming/visual.js#L404) |
| `start(t)` | Inicia el objeto. | [L502](streaming/visual.js#L502) |
| `update(camera, {allowUpload=true,now=performance.now()}={})` | Actualiza el objeto. | [L553](streaming/visual.js#L553) |
| `report()` | Devuelve informe de el objeto. | [L630](streaming/visual.js#L630) |

### Temporal antialiasing (0.10.20, opt-in)

Set `settings.rendering.aa.enabled = true` and `settings.rendering.aa.mode = "temporal"` (or `renderer.postprocessing.aa.mode` at runtime). Spatial AA remains the default. The native HDR resolve uses eight Halton jitter phases, camera reprojection from depth, previous linear HDR and depth in alpha, depth rejection and neighborhood clipping. It does not provide independent motion vectors for moving meshes, skins, particles, wind or reactive transparency. Those cases, video, weather, editor gizmos, diagnostic/offscreen views and budget denial use the existing spatial filter. In the editor use camera preview to disable gizmos. Since 0.10.26 the two histories and uniform cost 16 bytes per output pixel + 144 bytes. Internal resolution changes rebind inputs and invalidate history without replacing same-size output textures. Disable, sustained incompatible content and budget denial release the allocation. Hi-Z/visibility caches may miss when jitter changes; performance must be measured. `renderer.stats.temporal*` exposes active mode, history admission, fallback, error and bytes. When eligible, reduced resolution uses jitter-aware temporal reconstruction on the output grid within the same HDR pass. Native diagnostics expose `temporalUpscaling`, `temporalWidth` and `temporalHeight`. This is camera-only reconstruction; no guarantee of native visual equivalence or per-object motion support.
