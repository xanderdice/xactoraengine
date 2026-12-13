# Arquitectura técnica — rama 0.10

## Responsabilidades

| Capa | Entrada / código | Responsabilidad |
|---|---|---|
| Aplicaciones | `editor/main.js`, `tools/game-export/game.js` | Autoría, UI, archivos, exportación, elección de sistemas |
| Runtime común | `src/assets/project-game.js` | `openProjectGame`, preparación de escena y assets, apertura y cierre de sesión |
| Motor | `src/engine.js` | Inicialización, proyección visual, servicios compartidos, ciclo de vida |
| Sesión | `src/core/worker-scene-session.js`, `simulation-worker.js` | Comandos, snapshots, pacing de presentaciones, cierre |
| Simulación | `src/core/simulation-worker-runtime.js`, `clock.js`, `simulation-step.js` | World lógico, Clock y sistemas de simulación |
| Presentación | `src/core/frame-presentation.js`, `src/renderer/` | Timing validado, renderer, pipeline asíncrono |
| Assets | `src/assets/`, `src/gpu/`, `src/streaming/` | Lecturas, compresión, transferencias, residencia, fences |
| Autoría | `editor/authoring.js`, `editor/inspector.js`, `editor/material.js` | Documentos v2, controles guiados por esquema, comandos y guardado |

La interfaz de editor no posee una simulación propia. Main mantiene un World de proyección visual, plantillas de assets y consultas locales; no debe convertirse en una segunda autoridad lógica. La cámara de viewport es un Actante auxiliar que se agrega sólo al documento de ejecución, y no se guarda ni exporta. Las herramientas sólo modifican valores de gesto separados y solicitan cambios al Worker. El Clock mide simulación y no debe depender de completar trabajo GPU. Cada instancia tiene una autoridad temporal; dos pestañas con instancias separadas tienen sus propios recursos.

## Contratos

- Escenas v2 con GUID persistente, jerarquía, TRS, componentes y referencias de assets. Ejes LH: +X derecha, +Y arriba, +Z adelante. No reutilizar una identidad de Actante destruido dentro del runtime.
- El esquema `sceneComponentSchemas`, `sceneComponentOptions` y codec `src/core/scene.js` gobiernan los componentes. El inspector trabaja sobre copias del documento de autoría y usa el codec; no modifica proyecciones gráficas directamente. Los campos no fijados permanecen ausentes, no se serializan los valores sugeridos del formulario. La validación completa de assets y topología se realiza en el cargador común.
- `.mat` es la fuente de verdad de parámetros y referencias PBR. `materialFieldSchema` y `materialDocument()` son compartidos. Guardar y recargar mediante transacción; conservar texturas si los mapas no cambian, retirar buffers anteriores mediante fences.
- Scripts usan `this.actant`, `this.dt`, `onInitialize`, `onEnable`, `onUpdate()`, `onDisable`, `onDestroy`. Los bindings guardan referencias y atributos; el origen del editor no ejecuta código arbitrario del proyecto.
- `editActants` procesa lotes TRS en una sesión pausada, valida todo antes de modificar, captura una proyección sin avanzar simulación. Componentes y topología aún requieren recarga de sesión. No usar una recarga por cada movimiento de gizmo.
- El renderer necesita timing finito y no negativo. La sesión construye el delta de presentación a partir del Clock del Worker y la última presentación efectiva. Nunca permitir que `undefined` contamine la exposición automática.
- El importador decide rango o carga completa automáticamente. No precargar binarios completos en el consumidor por comodidad. No copiar texturas ni geometría recuperable en memoria permanente sin necesidad demostrada. No introducir cachés, nuevas dependencias o downscale de fuentes como solución incidental.

## Validación

La comparación de la rama 0.10 con 0.9.259 debe conservar escenas, resoluciones, ajustes, hardware, navegador, metodología y umbrales. Medir cadencia, colas, tiempo de CPU/GPU, transferencias, estabilidad y memoria por categorías. El laboratorio nativo actual verifica escenas pequeñas y no constituye la certificación del motor completo. Mantener el A/B histórico .184 y los 16 criterios en la referencia original hasta migrarlos de manera verificable; no relajar umbrales para declarar PASS.

## Editor panels in 0.10.3

`editor/panel-tools.js` operates on detached authoring records, no simulation loop. `tools/editor-projects.js` provides authorized file metadata and management services. GLB metadata uses the existing range parser with a bounded JSON read; it does not create meshes, materials, or GPU resources. Audio audition uses the existing authenticated media endpoint and browser controls. These application features do not add a Clock, GPU pipeline or project-specific rules to the engine. The original preview implementation is deliberately not restored where it depended on a separate local scene and `startPreview()`.
