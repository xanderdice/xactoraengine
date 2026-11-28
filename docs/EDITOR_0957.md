# 0.9.57 — Cámara de seguimiento

## Base y evidencia

ZIP 0.9.56 verificado, SHA-256 `8b555872bd99ddb401630355a4a4f2832555c6ed847ed99952d8389d80ace460`. Auditoría WebGPU nativa del operador 0.9.56 aprobada: `cameraRelativeControls:true`, `playerControls:true`, `passed:true`, `validationError:null`, GUIDs y recursos liberados. 1061×470, 799.858 triángulos, 23 draws, 0 draws de sombras, 1 vista cacheada; CPU envío 1,330 ms, GPU instrumentada 1,048576 ms, frame 16,005 ms. Muestra no controlada; no inferir regresión o mejora sistemática. Prueba específica de audio del operador no aportada.

## Uso y contrato

Habilitar Control del jugador en un Character Controller y Seguir al jugador en la cámara activa. En cámaras antiguas usar Añadir para incorporar los campos opcionales. `camera.followPlayer` false/ausente conserva comportamiento anterior. `camera.followOffset` es el desplazamiento en metros de mundo LH desde el centro de la cápsula; default `[0,2,-5]`. No se rota con el personaje. La cámara apunta al centro de la cápsula usando su campo target existente. Con `character.cameraRelative:true`, el jugador usa la orientación de esta cámara.

El seguimiento usa un único character activo/habilitado con `playerInput:true` en World. Sin candidato o con varios no cambia la pose (no hay selección arbitraria). No sigue si la cámara es ancestro del jugador, tiene matriz local authored, tiene cuerpo/controlador físico habilitado o su padre es singular. Padres afines invertibles (rotación/escala) admitidos mediante la misma operación de conversión de gizmos, ahora centralizada en math.js y reexportada desde gizmos. No agregar GUID de objetivo, índice de plantilla, reconciliador, segundo reloj ni nuevo sistema. CameraFollow es una función sin estado adicional; se llama al iniciar simulación y tras gameplay/física antes de streaming/render/audio. No se ejecuta en Edit o Pause. En editor Stop reconstruye el checkpoint, incluyendo target/TRS y configuración; el target y la posición de la cámara durante Play son mutaciones runtime, no se autoguardan. El runtime sin editor conserva su pose de juego.

Codec v1/v2 valida booleano y vector finito no nulo; escenas anteriores legibles, lectores estrictos anteriores rechazan nuevos campos. No cambios en contrato de prefabs vinculados ni overrides, no ejecución de JS externo. Sin suavizado/interpolación, órbita, colisión de cámara, selección explícita multijugador, controles touch o animación automática.

## Pruebas

- 37/37 pruebas focalizadas finales: input, lifecycle, codec e Inspector. La primera ejecución 36/37 falló en el test de loop por enviar KeyW antes de instalar el Input lazy; se inicializó el Input real en el fixture, sin cambiar lógica de producción ni tolerancias. Suite final `npm test`: 833/833; `npm run check`: 254 archivos JS.
- `python tests/editor-dom.py`: código 0. Configuración del Inspector/guardado, desplazamiento con teclado y solver CPU, offset y Stop con cámara authored restaurada y archivo byte-idéntico; regresiones GLB, materiales, audio, scripts, prefabs independientes, autoguardado y reapertura aprobadas. DOM/HTTP/disco/física CPU/Web Audio reales, GPU/LocalStorage simulados, RAF simplificado. No certifica hardware móvil ni gamepad físico.
- Gate `cameraFollow` en auditoría nativa existente: añade cámara authored al checkpoint temporal, sigue jugador desplazado, compara offset/target y reconstrucción de la cámara original. GPU física pendiente. Las pruebas Node y DOM cubren la operación y restauración; no se ejecutó la auditoría GPU nativa localmente.
- Tamaño JS producción: núcleo 782456→784620 B (+0,277%), editor 203748→205432 B (+0,827%), tools 100375 B idénticos. Total 1086579→1090427 B (+0,354%). Grafo de imports literales 254 módulos/927 aristas, 0 ciclos/imports relativos ausentes detectados. Revisión focalizada, no certificación exhaustiva de código muerto. Un módulo de producción nuevo, cero dependencias, managers, shaders o pasadas GPU. Renderer no alterado en su comportamiento; se trasladó únicamente la matemática compartida de gizmos. No se midieron FPS o coste CPU del seguimiento en hardware físico.

START 8918, ZIP sin validation/. Siguiente: obstáculos de cámara, touch y animaciones.
