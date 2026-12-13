# 0.9.1 — Entrada de juego (F/A)

## Evidencia anterior
0.9.0, Lighting Lab nativo: 77 aprobadas, 0 fallos bloqueantes, 1 experimental UV2 conocido, 8 omitidas. Log `validation/native-0.9.0-lighting.txt`. P50/P95 GPU post activo .589824/1.769472 ms; 0.8.3 .32768/1.179648 ms (+80%/+50%, sesiones independientes, sin atribución causal). CPU render P95 .350 ms. Web Audio nativo no fue enviado; pendiente.

## Contrato de entrada
El runtime no tenía entrada general: los ejemplos contenían lógica de cámara y diagnósticos propios. `src/core/input.js` proporciona un único propietario de estado de entrada crudo. `engine.input` lo crea perezosamente al primer acceso; la aplicación puede también instanciar `Input(canvas)` independiente desde `src/engine.js`. No se agrega actualización, polling, asignación ni lectura de layout por frame del motor. Un Set de códigos físicos y un Map de punteros activos; se actualiza cada registro in-place mientras se mueve. Gamepad solo se consulta cuando el juego lo solicita.

```js
canvas.tabIndex = 0;
canvas.style.touchAction = 'none'; // solo si el juego captura los gestos
const input = engine.input;
engine.fixedSystems.add(dt => {
    if (input.isDown('KeyW')) { /* mover según dt */ }
    for (const pointer of input.pointers.values()) { /* gestos de juego */ }
    const pad = input.getGamepad(); // consultar solo si se necesita
});
```

Teclado limitado al canvas enfocado (hacer clic o focus explícito); no se interceptan formularios externos ni se llama preventDefault. El juego decide si evita acciones por defecto, por ejemplo Space/scroll. Los estados `keys` y `pointers` y sus registros se tratan como solo lectura por los consumidores. `getPointer(id)` devuelve el registro vivo o null; coordenadas x/y en píxeles CSS del viewport, presión y botones según Pointer Events. Punteros presionados solamente, no hover, sin detección de gestos/acciones ni historial de transiciones; entre muestras podría perderse una pulsación breve. El navegador libera captura al terminar; se intenta capturar en pointerdown y liberar al limpiar. `clear()` al blur del canvas/ventana, al ocultar documento y al detener motor. La entrada cruda puede volver a recibirse mientras el motor está parado; el juego decide cuándo consumir. `dispose()` elimina escuchas mediante AbortController y libera capturas; el motor lo invoca al disponer y perder dispositivo. Gamepad depende de soporte/permiso/gesto del navegador, no se implementa mapeo, vibración ni dead zone. Las excepciones de permiso de la API nativa se propagan. Ningún polling global ni cambios de lógica de cámara de las demos.

## Validación
Cuatro regresiones Node: teclado/blur/visibilidad, multitouch independiente y actualización in-place, polling bajo demanda y desconexión idempotente, creación perezosa/stop/disposición del Engine. 678/678 pruebas y 224 controles de sintaxis. Núcleo 86→87 JS, 715434→718363 B (+0.409%), gzip9 246325→247175 B (+0.345%). Un archivo nuevo, uno existente modificado. Sin shaders, pipelines, buffers GPU o dependencias nuevas. No se ha medido rendimiento de input nativo/móvil. Prueba `examples/input-smoke.html`: eventos sintéticos del navegador mediante botón, más visualización manual de teclado, dos dedos y consulta de gamepad. No confundir prueba sintética con hardware real. Validar Run All, audio nativo, 600 s y móviles antes de promoción.

## Cierre
Siguiente: 0.9.2 runtime mínimo de personajes/gameplay, 0.9.3 contrato API/escenas, 0.9.4 editor e integración mínima, 1.0 RC validación final. Agrupación provisional según gates, no calendario ni promesa de funcionalidades completas. Path Tracing Baker pospuesto. `CODING_RULES.md` y `AGENTS.md` siguen siendo obligatorios. No duplicar entrada cruda en demos nuevas; los diagnósticos de órbita y eventos discretos de la demo anterior conservan contratos distintos y no se sustituyen sin pruebas de equivalencia.
