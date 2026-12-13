# 0.9.115 — Estabilización de autoría y auditoría de dependencias temporales (candidata)

## Alcance y evidencia de base

Se parte del ZIP 0.9.114 SHA-256 `e22a535264bdfa77c285f18a081c2d133f48e247b5d124b33c149689cda6bf1d`; referencia 0.9.113 `d66ebb773f8f0ce182818ffbbb4331c86117f40125dadd97fd96a1577daf055c`. Ambos íntegros. AGENTS.md `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`, conservado byte por byte. Los 104 archivos `src/` se conservan íntegros respecto de ambas bases. No se alteran formatos, dependencias, API, escena ni valores de simulación. Los dos informes completos de Unified Update y la auditoría nativa general de 0.9.114 fueron aprobados por el operador después del checkpoint anterior. P99 máximo de envíos 17,495 ms; Worker de fixture 599 pasos en bloqueo de 10 s, llegada 10 s, cero raycasts fallidos y descartes. No se exige repetirlos por esta entrega de autoría.

## P0 — Editor DOM

Ejecutadas las suites originales completas de 0.9.114 y 0.9.113 aisladamente con el mismo entorno Node v22.16.0, Playwright y Chromium local, con GPU simulada y servicios/archivos reales de prueba. Ambas terminaron con código 0. Pasaron las comprobaciones originales de captura interactiva y vista independiente de Empty.json. Esto no establece la causa del fallo histórico de preview dentro de 300 ms ni demuestra que no pueda reaparecer. Se mantienen todas las comprobaciones y tolerancias de preview originales.

Se identificó una condición concreta: `bindViewport` descartaba incondicionalmente la rueda cuando `previewQueue.active` existía, aunque el trabajo estuviera esperando únicamente lectura de caché. El caso añadido en `tests/editor-dom.py` reutiliza el bloqueo explícito de `previewRead` de un GLB, despacha la rueda en el canvas durante ese bloqueo, compara la pose antes/después y, tras liberar la lectura, comprueba escritura real metadata-only observada y `editorViewport` en disco. Con código 0.9.114 y esa regresión se obtuvo `AssertionError: Viewport wheel discarded during pending previewRead`. Con la corrección se observó `Viewport wheel during pending previewRead: accepted and persisted`. No se demuestra retrospectivamente que esa condición provocara el fallo histórico de Empty.json, pero reproduce un fallo real del mismo contrato de navegación/persistencia.

Corrección mínima en `editor/main.js`: no rechazar la rueda por un preview activo. Se conservan las guardas de juego, cámara de juego, operación de autoría ocupada y falta de proyecto, el debounce de 250 ms, el FIFO, el escritor atómico y la ruta metadata-only. El preview tiene cámara temporal distinta y no cambia la pose del editor. No se cancela la lectura ni se crea otro temporizador, render, caché o persistencia; no se toca la interacción del gizmo ni de vuelo. `tests/editor-preview.test.js` comprueba además que durante un readback simulado pendiente la cámara de autoría es independiente, que la restauración renderiza su pose más reciente y que se liberan los recursos.

Los ensayos de latencia del DOM (una pasada por versión; no un benchmark alternado suficiente para atribuir cambios; GPU simulada):

| Medición | 0.9.113 | 0.9.114 | 0.9.115 | 114→115 |
|---|---:|---:|---:|---:|
| Preview 3D hit P50 (ms, 10 muestras) | 49,1 | 44,3 | 56,4 | +27,3% |
| Preview 3D hit P95 | 66,5 | 55,9 | 60,7 | +8,6% |
| Preview 3D miss P50 | 114,0 | 97,8 | 104,6 | +7,0% |
| Preview 3D miss P95 | 168,6 | 114,2 | 138,1 | +20,9% |
| Raster P50 (ms, 20 muestras) | 24,4 | 22,5 | 22,6 | +0,4% |
| Raster P95 | 31,9 | 32,7 | 31,6 | −3,4% |
| Raster P99 | 33,3 | 33,7 | 35,2 | +4,5% |

La corrección no altera el algoritmo de preview ni añade trabajo por frame. Los ensayos muestran variación y una subida observada en hit/miss 3D; no hay evidencia de mejora de rendimiento ni atribución causal a la corrección. El criterio funcional del evento controlado es 0/1 aceptado en base y 1/1 en candidata, no una medición de latencia o rendimiento general.

## P1 — Mapa de ownership y dependencias

| Responsabilidad | Autoridad actual y consumidor | Impedimento para Worker de proyectos completos |
|---|---|---|
| World / identidad / escena | `world.js`, `scene.js`, `scene-manager.js`; `SceneSession` y `ProjectResources` resuelven y cargan assets en editor/export | `instantiateScene` exige `engine.renderer` y verifica ownership de render; modelos nativos mezclan recursos y actantes. No fingir renderer headless ni duplicar el codec, GUIDs o el ECS. |
| Clock / scripts | `clock.js`, `scripts.js`, `simulation-step.js`; scripts antes de animación y física | Worker usa los mismos sistemas, pero `configureSimulation` sólo recibe API reducida; `Script.engine` puede acceder a capacidades no presentes. Registro de clases de confianza no implica autorización de JS authored. |
| Transform / animación | `world.js`, `animator.js`, `physics-presentation.js`; estado autoritativo y TRS visual separados | Worker no tiene PhysicsPresentation ni transporte de poses esqueléticas o estados estructurales. Attachments suben a frecuencia de simulación; los estados visuales diferidos dependen de consumidores. No transmitir mallas, texturas ni estado de rig completo indiscriminadamente. |
| Física | `physics.js` y streaming físico fijo; lee estado completo, input y dirección de cámara cuando corresponde | En Worker no existen `_readPlayerInput` ni `_cameraRelativeMove` por defecto. No hay protocolo para input, cambios de topología o eventos de colisión. Streaming físico requiere fuentes y control de residencia propios. |
| Cámara / input | `engine.js` actualiza controlador en presentación tras `physicsPresentation.begin`; `camera.js` modifica pose y `viewDelta`; `input.js` conserva estado de navegador y consume edges/deltas | Dirección de gameplay dependiente de presentación (reproducida abajo). No mover lectura de DOM al Worker ni consumir delta dos veces. |
| Origen / streaming | `engine.js` actualiza origen en fijo y presentación, sincroniza streaming; física actualiza tiles en fijo, visual/static streaming en presentación | Worker no ejecuta `Engine.updateOrigin` ni el puente con streaming visual; separar autoridad de ancla y revisión de origen antes de snapshots. |
| Audio | `AudioSystem` es owner de Web Audio, voces, clips/buses; `Engine` llama update en presentación | Contexto y PCM permanecen locales al consumidor; definir comandos/eventos únicos, sincronización y limpieza, no copiar buffers ni disparar por cada snapshot. |
| Renderer / GPU | `renderer.js`, resources, skinning, render graph; presentación y queue fences en `Engine` | Consumidor necesita pose visual coherente, GUID/revisión de estructura y recursos compartidos; snapshot actual 17 floats por objetivo fijo no es un protocolo general. |
| Editor / export | `editor/main.js` Play/Stop y checkpoint; `project-game.js` y `SceneManager` cargan export; mismo runtime | Mantener autoría inmutable, lifecycle, rollback, Pause/Step/Stop, confianza y fallback; no adoptar Worker sin paridad. |

### Bloqueante demostrado: dirección de movimiento relativa a cámara

`Engine._cameraRelativeMove` usa `cameraRelativeMove` (lee `camera.transform.update()` y `cameraViewTarget`) durante `Physics.step`; `Engine.start` llama `updateCameraController` en presentación, no en el fijo. La auditoría anterior comprueba alineación de cámara en frames presentados, pero mueve el personaje mediante `setCharacterMove` en coordenadas absolutas: no prueba este feedback cámara→gameplay. Un controlador que sigue una orientación que cambia durante los pasos fijos sólo publica esa orientación cuando se presenta. Además, cuando hay interpolación, escribe Transform y `viewDelta` reales a partir del estado visual. El problema existe también sin interpolación.

Reproducción CPU con timestamps sintéticos, no bloqueo real, no GPU, no Worker. Un Actant target rota 90°/s; cámara First Person le sigue; jugador distinto con `cameraRelative:true`, input adelante constante, velocidad 2 m/s y sin gravedad. Se ejecutan los sistemas reales y se replica el orden fijo/presentación, sin otro reloj. Al cabo de 1 s, con PhysicsPresentation habilitada:

| FPS cap | Presentaciones | Pasos fijos | X final (m) | Z final (m) | Descarte |
|---:|---:|---:|---:|---:|---:|
| 60 | 61 | 60 | 1,223178 | 1,322295 | 0 |
| 20 | 21 | 60 | 1,190162 | 1,354170 | 0 |
| 1 | 2 | 60 | 0 | 1,999999 | 0 |
| 0,1 | 1 | 60 | 0 | 1,999999 | 0 |

Sin interpolación: 60 FPS X=1,256500/Z=1,289834; 20 FPS X=1,222585/Z=1,322586; 1/0,1 FPS X=0/Z=1,999999. Target yaw idéntico ≈1,570795 rad, cero descartes. El problema es dirección/recorrido, no pérdida de pasos de Clock. No invalida la prueba previa de movimiento absoluto y espada; amplía su cobertura pendiente. La prueba reproducible (ejecutar en la raíz, vía Node ES Modules; copiar el bloque a `node --input-type=module` por stdin):

```js
import {World} from './src/core/world.js';
import {Clock} from './src/core/clock.js';
import {Script,ScriptSystem} from './src/core/scripts.js';
import {Physics} from './src/physics/physics.js';
import {AnimationSystem} from './src/animation/animator.js';
import {PhysicsPresentation} from './src/core/physics-presentation.js';
import {stepSimulation} from './src/core/simulation-step.js';
import {cameraRelativeMove} from './src/core/input.js';
import {updateCameraController} from './src/core/camera.js';
for(const fps of [60,20,1,.1]){
    const world=new World(),clock=new Clock({fps}),physics=new Physics(world);
    const animation=new AnimationSystem(world),physicsPresentation=new PhysicsPresentation(world);
    const target=world.createActant('target'),camera=world.createActant('camera'),player=world.createActant('player');
    camera.addComponent('camera',{});
    camera.addComponent('cameraController',{mode:'firstPerson',target:target.guid});
    player.addComponent('character',{playerInput:true,cameraRelative:true,speed:2,gravityScale:0});
    const engine={world,clock,physics,animation,physicsPresentation,camera,fixedSystems:new Set(),
        _readPlayerInput:()=>({x:0,z:1,jump:false}),_cameraRelativeMove:(x,z)=>cameraRelativeMove(camera,x,z)};
    engine.scripts=new ScriptSystem(engine);
    class Turn extends Script{onUpdate(){this.actant.transform.rotateAt(0,Math.PI/2,0);}}
    engine.scripts.add(target,Turn);updateCameraController(camera,null,0,physics);
    let frames=0;
    for(let i=0;i<=120;i++)clock.tick(i*1000/120,(dt,t)=>stepSimulation(engine,dt,t),(dt,alpha,legacy,t)=>{
        frames++;physicsPresentation.begin(alpha,t.fixedFrame);
        try{updateCameraController(camera,null,t.unscaledDeltaTime,physics);}finally{physicsPresentation.end();}
    });
    console.log(JSON.stringify({fps,frames,steps:clock.fixedFrame,player:Array.from(player.transform.position),
        targetYaw:target.transform.rotation[1],dropped:clock.report().droppedSimulationTime}));
    engine.scripts.dispose();
}
```

### Siguiente decisión solicitada al operador (AGENTS.md §§4,10)

Se detiene la fase de integración multihilo ante la anomalía. Propuesta: dar ownership fijo a la dirección/pose de cámara que afecta gameplay (sin otro Clock), separar únicamente los datos visuales necesarios mediante la presentación existente, resolver el orden causal sin ciclo personaje↔cámara, consumir edges/deltas de input una sola vez y probar equivalencia de trayectorias a 60/20/1/0,1 FPS. No duplicar controlador; evaluar si basta la lectura de estado de simulación anterior más el avance del controlador a frecuencia fija; preservar colisión de cámara, navegación y latencia visual. El orden exacto y el coste deben establecerse con pruebas, no trasladar a ciegas `updateCameraController`. Es una modificación significativa de la frontera simulación/presentación y requiere autorización del operador antes de ejecutar. Tras aprobación, agregar el escenario reproducido al informe único Unified Update como aserción de paridad, ampliar attachments encadenados, reparent/disable/destrucción, teleports y casos de origen/streaming. El presente documento es la evidencia reproducible del fallo, no otro laboratorio ni una auditoría aprobada del mismo.

P1 no cerrado; P2–P6 no iniciados. El Worker fixture existente sigue experimental; Play y export normales intactos. No migrar escenas, cambiar dependencias o activar multihilo por defecto. DDGI, física externa/WASM, networking/Pixel Streaming, locomoción/IK/root motion y demás aplazamientos siguen vigentes. No declarar 1.0 estable.

## Validación final de esta candidata

- `npm test`: 944/944, cero fallos, cero omitidas; incluye nueva aserción de readback y los escenarios CPU Unified Update existentes, sin cambiar umbrales.
- `npm run check`: 288 archivos JavaScript comprobados.
- Chromium: Editor DOM completo, Assets Layout, Virtual Layout y Runtime Entry (las cuatro con código 0). En Editor DOM pasaron el caso de rueda bloqueada, las comprobaciones originales de preview no-op (0 capturas extra de límite/reset), persistencia de Empty.json, recuperación de sesión, Play/Pause/Step/Stop y pérdida de dispositivo simulada. Runtime Entry aprobó el flujo consolidado de informe, cancelación, restauración y controles; no es certificación WGSL/WebGPU física. La prueba histórica de 300 ms no se reproduce en las tres pasadas completas aisladas y permanece bajo vigilancia.
- Se reutiliza evidencia física de 0.9.114; no se vuelve a exigir al operador el bloqueo de 10 s. No se repitió el probe de Worker real en esta candidata (núcleo y protocolo idénticos, cambios de laboratorio sólo de versión). Hardware móvil y GPU física nuevos no medidos.
- Sin nuevos módulos JS de producción, sin cambios de dependencias ni duplicación de mecanismos. La única modificación funcional es retirar la guarda de preview de la rueda; la nueva prueba Node asegura independencia de cámaras y limpieza.
