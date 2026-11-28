# Xactora Engine 0.9.45 — Autoría física persistente

## Alcance y contrato

En Inspector → Añadir componente, Rigidbody y Character Controller reutilizan el ECS y Physics existentes. Los cambios confirmados usan SceneSession y la cola de guardado habitual; duplicar crea GUID nuevo, Undo/Redo y reapertura conservan la identidad lógica. El documento mantiene las versiones de esquema v1/v2 y el manifest de assets derivado. No se agregan assets ni un gestor físico paralelo. Escenas antiguas compatibles con el codec actual; un lector anterior a 0.9.45 no conoce los dos nuevos tipos authored.

| Componente | Configuración persistente |
| --- | --- |
| Rigidbody (`rigidbody`) | enabled, type static/dynamic, mass, gravityScale, restitution, friction, allowSleep, angular, angularDamping |
| Character Controller (`character`) | enabled, radius, height, skin, stepHeight, slopeLimit (grados), groundSnap, gravityScale, speed, jumpSpeed, layer, mask |

Rigidbody usa Collider existente para colisiones; sin él puede caer libremente. Angular opt-in requiere esfera sólida. Character Controller usa su cápsula propia. No se permiten Rigidbody y Character Controller simultáneamente habilitados en el mismo actante, ni OBB/mesh/convex estático en un cuerpo móvil. El codec y el Inspector comparten validación, incluyendo geometría del controller, números finitos, límites de parámetros y máscaras. Los campos temporales del runtime son omitidos al capturar componentes vivos y rechazados si aparecen como configuración en JSON. No guardar estados sleep, velocidades, contactos, entradas o flags de character.

El solver existente integra TRS local como coordenadas de mundo. Se conserva el fast path para hijos de World.root y se admite un contenedor con matriz mundial identidad, sin antecesores dinámicos/controller ni matrixOverride del actante móvil. Play valida esta restricción antes de ejecutar; no se introduce conversión arbitraria de espacios ni soporte de física jerárquica general. Un nodo GLB protegido no se edita directamente; usar un actante authored contenedor de identidad para el personaje, respetando las restricciones del solver. No se implementa aquí kinematic rigidbody, joints authored ni collider de malla dinámica.

## Lifecycle y corrección física

- Edit sigue con simulationEnabled:false; el loop real de Engine no ejecuta fixed systems/física/scripts. Play reutiliza el checkpoint y ejecuta Physics, Pause suspende RAF, Stop reconstruye el subtree y restaura configuración y GUIDs. No se escribe el movimiento del juego a disco. No es sandbox ni restaura mutaciones globales/externas.
- SceneSession.replace elimina referencias destruidas de triggers/eventos y caches de Physics, invalidando índices cuando corresponde para reconstrucción perezosa. No emite eventos de salida de gameplay ni simula en edición.
- El barrido existente de cajas rechazaba contactos por tolerancia expresada en fracción del desplazamiento. La comparación ahora usa distancia espacial, preservando EPS y evitando que un redondeo float32 haga atravesar el suelo. Regresión con esfera dinámica angular directamente bajo World.root, independiente del editor.

## Evidencia ejecutada

- ZIP base íntegro, SHA-256 coincidente con traspaso. Operador confirmó GPU nativa 0.9.44: passed, gameCheckpoint, guidIdentity, guidReleased, released true; validationError null. No repetir como pendiente.
- `npm test`: 802/802 (796 heredadas + 6 nuevas), 0 fallos. Nuevos contratos de codec, Inspector, escena física, identidad/validación, lifecycle Engine y contacto. `npm run check`: 253 JS, código 0.
- `python tests/editor-dom.py`: ejecución final completa código 0. Inspector agrega/edita/elimina ambos componentes; autosave real, Undo/Redo, física CPU real inmóvil en Edit, activa en Play, Stop con escena de disco byte-idéntica y estado transitorio descartado. También regresión anterior de catálogos, importación/reimportación GLB, materiales, previews, historia, reapertura, GLB >16 MiB y WAV nativo. GPU y LocalStorage simulados; HTTP, disco, Chromium DOM, ECS, solver CPU, PNG, GLB y decode Web Audio reales. Sin page errors reportados. Dos intentos iniciales del test DOM se corrigieron: apertura de menú Undo omitida en el fixture y expectativa de velocidad negativa de un character ya grounded. No se redujeron los gates de producto.
- Ensayo A/B de contacto en Node, misma esfera angular masa 2, posición inicial [0,3,-4], impulso torque [0,1,0], 120 pasos de 1/60 s, altura esperada .5 m. 0.9.44: y=-7.6831746101379395, error absoluto 8.18317461013794 m; 0.9.45: y=.5, error 0 m (100% reducción de error en ese caso, no mejora FPS). No extrapolar a otros contactos.
- Tamaño JS sin comprimir: src 770068→775467 B (+5399, +0.70%); editor 184367→187809 B (+3442, +1.87%); tools 98845 B sin cambio. No son medidas RAM/VRAM. Sin módulos JS ni dependencias nuevas.

## Gate nativo y límites

`runEditorAudit` incorpora `gameplayComponents` al mismo gate de aprobación: caída/contacto, movimiento de controller, exclusión de estado temporal y restauración de GUID/configuración; limpieza de fixtures antes de checks renderizados. Es una prueba CPU explícita dentro de la auditoría WebGPU, no física ejecutada en la GPU. No hay dispositivo GPU físico accesible en el entorno de entrega; ejecutar en el equipo del operador desde Ayuda → Auditar editor → Auditoría WebGPU nativa. Esperar `gameplayComponents:true`, `gameCheckpoint:true`, `guidIdentity:true`, `guidReleased:true`, `released:true`, `passed:true`, `validationError:null` y los gates anteriores. No afirmar aprobación antes de recibir el log.

Aún no hay binding authored teclado/gamepad/touch ni scripts automáticos; control por API existente, input authored y scripts explícitos son siguiente bloque. No ampliar el alcance de física a jerarquías transformadas, floating origin en esas jerarquías, joints authored o aislamiento total sin diseño y pruebas. No certificación de FPS, GPU, móvil o salida audible.
