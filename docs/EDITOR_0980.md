# 0.9.80 — Interactive Preview No-op Elimination

Base 0.9.79 SHA-256 `f6ea8591fb72b32db31433bd7727d723396f8ff1472461412b400b77eaf26ddb`. Consola física del operador: `passed:true`, `validationError:null`, 799858 triángulos enviados, 23 draw calls, viewport 1061×470, CPU submit 0,620 ms, GPU instrumentada 1,572864 ms, frame 16,820 ms. Heap inicial/final 75734186/34378862 B; GPU final contabilizada 35859148 B. No prueba sesiones prolongadas ni una mejora de FPS; no hay registro de capturas interactivas en esta consola.

## Cambios y alcance

- `editor/main.js`: se compara yaw/pitch/zoom antes de solicitar una revisión; se distingue la última revisión mostrada de la pendiente, para no bloquear un reintento si la captura anterior falló o fue cancelada. Se conservan selección, invalidación, generación y cola existentes. No se modifica el ritmo de capturas para cambios de vista reales.
- `editor/preview.js`: `PreviewQueue.kick` usa el iterador de trabajos pendientes para detectar prioridad 2 sin crear un array temporal. No se altera el límite, orden ni propiedad de los recursos.
- Sin dependencias ni nuevos módulos productivos. Núcleo y tools idénticos. JS productivo: `src/` 824500 B, editor sin `audits/` 258766→258985 B, tools 111415 B; total 1194681→1194900 B (+219 B, +0,018%). No se atribuye reducción de tamaño al cambio.

## Pruebas y mediciones

`python tests/editor-dom.py`: nuevo caso con el servicio HTTP real y GPU simulada. Una captura lleva el zoom al máximo; tras 300 ms se emiten diez eventos de rueda de -100 separados 150 ms y se cuentan logs interactivos. Después de un reset real, diez resets adicionales separados 150 ms. En una copia de la base se ejecutó el mismo caso, con expectativa explícita de capturas positivas y salida tras el ensayo; 0.9.79 10+10, 0.9.80 0+0. El reset real debe producir una captura; las regresiones de selección y captura previas se conservan. 20×262144 B = 5 MiB de salida acumulada evitada, no memoria residente. No se ha medido el coste GPU físico o temporal de esos eventos.

`npm test`: 877/877. `npm run check`: 265 archivos JS. Primer intento concurrente de Chromium DOM interrumpido por límite de ejecución; repetición completa terminó código 0, sin omitir pruebas existentes. `python tests/editor-assets-layout.py` y `python tests/editor-virtual-layout.py` repetidos por separado, ambos código 0. GPU física 0.9.80 pendiente.

## Siguiente

`ProjectResources.load` analiza el GLB para resolver enlaces de material y detectar animación; `importGLB` vuelve a analizar los bytes tras admitirlos bajo CooperativeWork. No se ha eliminado esa doble interpretación: revisar coste y contratos de validación, ownership y admisión antes de cambiar la API. Los descriptores de malla/clip siguen leyéndose por captura y no se retienen GLB de preview de forma indefinida. Medir antes de cambiar residencia, sin introducir cachés paralelas ni degradar fuentes para física/LOD/streaming. Consolidación y backlog general abiertos.

AGENTS.md protegido SHA-256 `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`.
