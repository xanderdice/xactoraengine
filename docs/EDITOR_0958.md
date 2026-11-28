# 0.9.58 — Character Controller y Camera Controller independientes

## Base y autorización

ZIP 0.9.57 íntegro, SHA-256 `a2d7d6583e8aa5d20175c93de908157efcdcfaf4cd88e3a9b34c67ace93e8beb`. El operador pidió explícitamente separar el movimiento de personajes de las cámaras y proporcionar target de actante y distintos modos. No aportó una auditoría nativa 0.9.57 nueva: queda sin confirmar ese checkpoint físico específico. No se amplía el contrato de prefabs vinculados/overrides (pospuestos), no se ejecutan scripts externos.

## Contrato de componentes

- `character` (Inspector: Character Controller): solver de movimiento, cápsula, gravedad, suelo, pendientes, escalones, salto y velocidad. Puede recibir movimiento mediante `physics.setCharacterMove(actant,x,z)` / `physics.jump(actant)` o la entrada opt-in de jugador existente. `playerInput` y `cameraRelative` se conservan como opciones de entrada, no control de cámara. Los NPC/IA siguen funcionando sin cámara ni controles humanos.
- `camera`: proyección, FOV, near/far y punto de mira de mundo opcional legado. `cameraController`: comportamiento de la cámara, añadido desde el Inspector a un actante con Camera. El modo por defecto es `fixed` (sin movimiento automático). Un solo loop, sin manager, renderer, ECS ni reloj adicional.
- `cameraController.target`: GUID del actante objetivo, no nombre, índice runtime, asset ID ni vector de mundo. Catálogo virtualizado compartido: busca por ruta/nombre/GUID; excluye la cámara, sus descendientes, cursor y descendientes GLB generados. Referencia opcional y explícita: cualquier actante puede ser objetivo, sin requerir `character` ni `playerInput`. El controlador sólo actualiza la cámara activa durante simulación; sin búsqueda de jugadores, y no mueve al objetivo. Si no existe/está inactivo o el target es descendiente de la cámara, no sigue ni selecciona otro. Evita cámaras con matriz authored o movimiento físico propio y padres singulares. Admite padres afines invertibles.
- `cameraViewTarget` es la dirección común para renderer, skin LOD, streaming e input relativo; usa delta runtime desde el ojo para soportar floating origin y no sobreescribir `camera.target`. `viewDelta` y `controlState` son transitorios del componente, excluidos por codec; Stop restaura checkpoint y GUIDs. `viewAngles`, `flyAxes`, `flyDelta` se trasladan desde navegación del editor al módulo de cámara existente y se reexportan para conservar API. La entrada de cámara se obtiene del Input existente; no hay listeners paralelos de navegación runtime.

## Modos y atributos

| Modo | Comportamiento | Atributos relevantes |
| --- | --- | --- |
| `fixed` | Sin movimiento automático | enabled, mode |
| `freeFly` | WASD, Q/E, Shift ×3, mouse con botón izq./der. arrastrado | speed, sensitivity |
| `wasdFly` | Igual, sólo mientras se mantiene botón derecho | speed, sensitivity |
| `thirdPerson` | Detrás de la orientación horizontal del target, RMB ajusta yaw/pitch relativos, mira hacia lookHeight | target, distance, height, lookHeight, sensitivity, collision, collisionRadius |
| `firstPerson` | Altura configurable desde origen del target, orientación horizontal del target y RMB para yaw/pitch relativos | target, height, sensitivity |
| `orbit` | Órbita alrededor de lookHeight, inicializada desde la vista, RMB para rotar, rueda para zoom (0,1–10 × distancia) | target, distance, lookHeight, sensitivity, collision, collisionRadius |
| `topDown` | Vista cenital, altura total height + distance desde origen | target, height, distance, lookHeight |
| `lookAt` | Conserva posición, mira hacia target + lookHeight | target, lookHeight |

Defaults compartidos por runtime/codec/Inspector: speed 6 m/s, sensitivity .003 rad/píxel, distance 5 m, height 2 m, lookHeight 1 m, collision false, collisionRadius .2 m, target vacío. Shift acelera vuelo, diagonal normalizada; movimiento usa unscaledDeltaTime acotado a .05 s. Input de vuelo tiene prioridad sobre entrada automática humana del Character Controller mientras se controla cámara Free Fly o WASD Fly (RMB). No afecta órdenes manuales de IA. Mouse y teclado requieren foco del canvas; pérdida de foco limpia estado de Input. No pointer lock, gamepad de cámara ni touch. No rotación automática de personaje, suavizado, blending de cámaras, rail/cinemática ni proyección ortográfica nueva. First Person es cámara a altura de ojos con mouse arrastrado, no un sistema FPS completo ni arma/ocultación de malla.

Colisión opt-in para Third Person y Orbit reutiliza `Physics.sphereCastAll`; ignora colliders del target/cámara y sus descendientes, limita la distancia hasta el primer obstáculo, no cambia solver del personaje ni crea colliders. Usa colliders registrados (no toda malla renderizada), sin garantía de resolver un origen ya dentro de un obstáculo ni suavizado. Coste de consultas físicas no medido sobre móvil.

## Compatibilidad y referencias

Se mantiene `character` y su API. Las cámaras nuevas no ofrecen `camera.followPlayer`/`followOffset` en el Inspector; valores legacy ya existentes siguen legibles/editables y funcionan sólo si no hay `cameraController` explícito. La función anterior `updateCameraFollow` es alias del update unificado; la rama legacy reutiliza aplicación de pose y mantiene búsqueda del único jugador de 0.9.57 para no romper escenas antiguas. No se hace migración destructiva; añadir Camera Controller y elegir target sustituye el comportamiento antiguo. Camera Controller desactivado o fixed no activa fallback legacy. No se cambia la identidad de prefabs ni el asset manifest.

V2: target GUID; al reconstruir/duplicar documento se remapean referencias internas a las identidades efectivamente creadas. V1 (subárbol/duplicado/prefab independiente): índice de nodo sólo si el target está dentro del subárbol, GUID para referencias externas; se convierte a GUID al instanciar. Los índices inválidos y los números en V2 se rechazan antes de tocar World. Las referencias externas/dangling se conservan como GUID y son inertes cuando no resuelven; no se vinculan escenas automáticamente. No se construyen mapas de referencias adicionales cuando no hay referencias. Lectores de versiones anteriores estrictos no pueden abrir el nuevo componente. Los archivos antiguos se siguen leyendo.

## Pruebas realizadas

- `npm test` 838/838, `npm run check` 254/254; 42 pruebas focalizadas finales. Un fixture inicial de pérdida de foco falló porque su `activeElement` simulado seguía siendo canvas; se corrigió el evento de prueba para representar pérdida real de foco y se volvió a ejecutar. Los tests cubren ocho modos, seguimiento de target sin `character`, IA con movimiento manual en Engine, desactivación/objetivo eliminado, protección contra seguimiento de descendiente, RMB, vuelo y órbita/zoom, colisión de cámara con collider real CPU, floating origin, remapeo V1/V2, GUIDs, rechazo previo a mutación, datos transitorios excluidos, ciclo de vida. No es prueba de GPU física.
- `python tests/editor-dom.py` código 0: selección target virtual, autoguardado, Third Person y WASD Fly mediante mouse/teclado automatizados; aislamiento entrada del jugador; Stop con escena byte-idéntica y restauración. Regresiones anteriores de scripts, audio, GLB, materiales, prefabs independientes, proyecto/recursos, layout y persistencia completadas. WebGPU/LocalStorage simulados, DOM/HTTP/disco/física CPU/Web Audio reales, loop RAF simplificado. `python tests/editor-assets-layout.py` y `python tests/editor-virtual-layout.py` código 0; 10.000 actantes/assets. La primera corrida de navegador alcanzó la prueba de cámara pero fue interrumpida antes de terminar; la corrida final terminó completa.
- Gate `cameraControllers` añadido a auditoría nativa existente: target Rigidbody sin Character Controller, seguimiento correcto y restauración de referencia por GUID y exclusión de estado transitorio. Se conserva `cameraFollow` para compatibilidad. Pendientes auditorías WebGPU nativas 0.9.57/0.9.58. No declarar FPS, GPU, móviles ni mandos físicos certificados.

## Tamaño y auditoría estática

JS de producción (bytes): src 784.620 → 794.501 (+1,259%); editor 205.434 → 210.028 (+2,236%); tools 100.375 → 100.375. Total 1.090.429 → 1.104.904 (+1,327%, 14.475 bytes). Grafo estático de imports literales: 254 módulos, 933 relaciones, cero ciclos y cero imports relativos ausentes. No se añadieron módulos JS, dependencias ni pasadas GPU. Revisión de redundancias focalizada en módulos modificados, no prueba exhaustiva de ausencia de código muerto. START.bat y puerto 8918 conservados.
