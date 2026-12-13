# Xactora Engine 0.9.232 — Configuration Architecture Refactor

## Base y reglas

Base: ZIP original 0.9.231 preservado. AGENTS.md intacto byte por byte, SHA-256 `b847db7635609638f941662ecd6a2ac319d99286ebfe87aa6955b29daed1310b`. CODING_RULES.md ausente. No dependencias nuevas ni cambios de lenguaje, protocolo Worker, algoritmos de Clock, física o WGSL.

## Responsabilidades

- `src/core/clock.js`: descriptores de tiempos de autoría (el API Clock sigue admitiendo frecuencias propias de runtime).
- `src/gpu/resource-policy.js`: descriptores de perfiles globales y subsistemas; global no válido en el motor global.
- `src/renderer/adaptive-quality.js`: campos de adaptación y escalas de autoría.
- `src/assets/project-settings.js`: contrato del proyecto, composición y validación, forma persistente esparsa; opciones UI de resolución no limitan dimensiones custom válidas del manifiesto. `gameSettings` reexportado por `project-game.js`. Eliminado `src/core/runtime-settings.js`, todos sus consumidores activos actualizados.
- `src/core/settings-schema.js`: funciones simples para crear, congelar y validar descriptores; no tiene estado ni dependencias de subsistemas.
- `scene-settings.js`: composición por referencia y validación de documento y relaciones; delegación de aplicación gráfica a environment/post-presets. Los contratos pertenecen a sus módulos propietarios. La gravedad sigue aplicándose en Worker. No mover buffers ni recursos WebGPU al Worker.
- Los esquemas de escena conservan nombres y formato, los defaults de contexto de runtime no se confunden con defaults de autoría. Editor, proyecto y escena conservan sus respectivas responsabilidades y almacenamiento. Añadir campos declarados compatibles no requiere un formulario paralelo, pero implementar su comportamiento sigue siendo responsabilidad del sistema. No es una auditoría exhaustiva de todas las propiedades internas del motor.
- Corrección adicional: el controlador adaptativo tolera ausencia de módulos gráficos opcionales al comparar y restaurar sus ajustes. El fallo de ciclo de vida se reprodujo en el ZIP base, y pasó después de la corrección. No se alteraron criterios de pruebas.

## Evidencia de validación

Linux Node v22.16.0. Producto 340/340. Regresión completa final 1204/1205; fallo `opt-in Engine worker scene automatically pumps controls ...` con `Worker session input, backpressure or clock ownership`. Primera prueba individual falló; repetición individual pasó. La causa del fallo temporal no está certificada. No declarar regresión integral PASS. Suite AdaptiveQuality 14/14; prueba específica de ciclo de vida de juego empaquetado PASS. Sintaxis 383 JS. Integridad A/B 3/3, referencia histórica preservada, inventario candidato actualizado incluyendo importaciones nativas transitivas; hash de árbol src calculado sobre rutas ordenadas, NUL, SHA-256 por archivo y salto de línea. No se ejecutó comparación A/B física. Inspector Chromium PASS con módulos reales, sin GPU, 180/220/320/460 px, HDR, presets y controles de proyecto. Comparación contra ZIP original: esquema de escena exacto, tres JSON de escena idénticos, esquema runtime equivalente (omisión de `integer:false` redundante), 60 combinaciones de manifiesto gameSettings equivalentes. Análisis estático de imports relativos sin ciclos detectados. No se realizó validación integral DOM, física WebGPU, medición RAM/VRAM ni certificación de hardware. No afirmar una ganancia de rendimiento a partir de la reducción de tamaño de scene-settings.js.

## Pendientes

Mantener objetivos N5030/UHD605/4 GB y móviles modestos. La regresión temporal de Worker merece diagnóstico separado; no relajar umbrales. GI y volumétricas experimentales, skybox HDR de alta definición separado de IBL, AO sobre iluminación indirecta y LUT .cube persistente pendientes según continuidad anterior. Ejecutar pruebas físicas desde Unified Update Lab, acción única y único JSON. Conservar AGENTS.md como solo lectura.
